import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Download,
  FileCode2,
  FilePlus2,
  FileText,
  Printer,
  Square,
  Trash2,
  Volume2,
} from "lucide-react";
import { INITIAL_SCIENTIFIC_DOCS, SAMPLE_LAB_IMAGE_PATH } from "../data/synthesisContent";
import type { ScientificDoc, TocHeading, UiLanguage } from "../types";
import { requestServerTts, speakWithBrowserFallback, stopBrowserSpeech } from "../utils/ttsClient";

interface ScientificEditorViewProps {
  uiLang: UiLanguage;
}

const DOCS_STORAGE_KEY = "eduswatt_scientific_docs_v1";

function extractTocHeadings(body: string): TocHeading[] {
  const lines = body.split(/\r?\n/);
  const headings: TocHeading[] = [];
  let c1 = 0;
  let c2 = 0;
  let c3 = 0;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    const match = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (!match) continue;
    const level = match[1].length as 1 | 2 | 3;
    const text = match[2].trim();

    if (level === 1) {
      c1 += 1;
      c2 = 0;
      c3 = 0;
    } else if (level === 2) {
      if (c1 === 0) c1 = 1;
      c2 += 1;
      c3 = 0;
    } else {
      if (c1 === 0) c1 = 1;
      if (c2 === 0) c2 = 1;
      c3 += 1;
    }

    const numberLabel =
      level === 1 ? `${c1}.` : level === 2 ? `${c1}.${c2}` : `${c1}.${c2}.${c3}`;

    headings.push({
      id: `sec-${i}-${c1}-${c2}-${c3}`,
      level,
      numberLabel,
      text,
      lineIndex: i,
      wordCount: 0,
    });
  }

  return headings;
}

function escapeLatex(text: string): string {
  return text
    .replace(/\\/g, "\\textbackslash{}")
    .replace(/&/g, "\\&")
    .replace(/%/g, "\\%")
    .replace(/#/g, "\\#")
    .replace(/_/g, "\\_");
}

function buildLatexSource(doc: ScientificDoc): string {
  const lines = doc.body.split(/\r?\n/);
  const outLines: string[] = [];
  let inList = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      if (inList) {
        outLines.push("\\end{enumerate}");
        inList = false;
      }
      outLines.push("");
      continue;
    }

    if (line.startsWith("### ")) {
      if (inList) {
        outLines.push("\\end{enumerate}");
        inList = false;
      }
      outLines.push(`\\subsubsection{${escapeLatex(line.slice(4).trim())}}`);
    } else if (line.startsWith("## ")) {
      if (inList) {
        outLines.push("\\end{enumerate}");
        inList = false;
      }
      outLines.push(`\\subsection{${escapeLatex(line.slice(3).trim())}}`);
    } else if (line.startsWith("# ")) {
      if (inList) {
        outLines.push("\\end{enumerate}");
        inList = false;
      }
      outLines.push(`\\section{${escapeLatex(line.slice(2).trim())}}`);
    } else if (/^\d+\.\s+/.test(line)) {
      if (!inList) {
        outLines.push("\\begin{enumerate}");
        inList = true;
      }
      outLines.push(`  \\item ${line.replace(/^\d+\.\s+/, "")}`);
    } else if (line.startsWith("$$") && line.endsWith("$$")) {
      if (inList) {
        outLines.push("\\end{enumerate}");
        inList = false;
      }
      outLines.push("\\[");
      outLines.push(`  ${line.slice(2, -2).trim()}`);
      outLines.push("\\]");
    } else {
      if (inList) {
        outLines.push("\\end{enumerate}");
        inList = false;
      }
      outLines.push(line);
    }
  }

  if (inList) {
    outLines.push("\\end{enumerate}");
  }

  return `\\documentclass[11pt,a4paper]{article}
\\usepackage[utf8]{inputenc}
\\usepackage[T1]{fontenc}
\\usepackage{amsmath,amssymb}
\\usepackage{geometry}
\\geometry{margin=2.5cm}

\\title{${escapeLatex(doc.title)}}
\\author{${escapeLatex(doc.authors)} \\\\ \\small ${escapeLatex(doc.affiliation)}}
\\date{${doc.updatedAt}}

\\begin{document}
\\maketitle

\\begin{abstract}
${escapeLatex(doc.abstractText)}
\\end{abstract}

\\noindent\\textbf{Keywords:} ${escapeLatex(doc.keywords)}

\\tableofcontents
\\newpage

${outLines.join("\n")}

\\end{document}
`;
}

export const ScientificEditorView: React.FC<ScientificEditorViewProps> = ({ uiLang }) => {
  const isFr = uiLang === "fr";

  const [docs, setDocs] = useState<ScientificDoc[]>(() => {
    try {
      const saved = localStorage.getItem(DOCS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as ScientificDoc[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Fallback to initial docs
    }
    return INITIAL_SCIENTIFIC_DOCS;
  });

  const [selectedId, setSelectedId] = useState<string>(docs[0]?.id ?? "doc-acoustics-fr");
  const [viewMode, setViewMode] = useState<"split" | "edit" | "preview">("split");
  const [includeSampleFigure, setIncludeSampleFigure] = useState<boolean>(false);
  const [ttsStatus, setTtsStatus] = useState<string>("");
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);

  const activeDoc = useMemo(
    () => docs.find((d) => d.id === selectedId) ?? docs[0],
    [docs, selectedId]
  );

  useEffect(() => {
    try {
      localStorage.setItem(DOCS_STORAGE_KEY, JSON.stringify(docs));
    } catch {
      // Ignore storage quota issues
    }
  }, [docs]);

  useEffect(() => {
    return () => {
      stopBrowserSpeech();
      if (previewAudioUrl) URL.revokeObjectURL(previewAudioUrl);
    };
  }, [previewAudioUrl]);

  const headings = useMemo(() => extractTocHeadings(activeDoc.body), [activeDoc.body]);

  const wordCount = useMemo(() => {
    const words = activeDoc.body.trim().split(/\s+/).filter(Boolean);
    return words.length;
  }, [activeDoc.body]);

  const updateActiveDoc = (patch: Partial<ScientificDoc>) => {
    const today = new Date().toISOString().slice(0, 10);
    setDocs((prev) =>
      prev.map((d) => (d.id === activeDoc.id ? { ...d, ...patch, updatedAt: today } : d))
    );
  };

  const handleCreateDoc = () => {
    const id = `doc-${Date.now()}`;
    const newDoc: ScientificDoc = {
      id,
      title: isFr ? "Nouveau manuscrit scientifique" : "New Scientific Manuscript",
      authors: "Auteur Principal",
      affiliation: "EduSwatt Research",
      abstractText: isFr
        ? "Résumé analytique de l'étude..."
        : "Analytical abstract of the study...",
      keywords: isFr ? "Signal, Acoustique, Édition" : "Signal, Acoustics, Authoring",
      language: uiLang,
      updatedAt: new Date().toISOString().slice(0, 10),
      body: isFr
        ? "# Introduction\n\nRédigez votre section ici.\n\n## Méthodologie\n\n$$E = mc^2$$\n\n# Conclusion\n\nSynthèse des résultats."
        : "# Introduction\n\nWrite your manuscript section here.\n\n## Methodology\n\n$$E = mc^2$$\n\n# Conclusion\n\nSummary of findings.",
    };
    setDocs((prev) => [newDoc, ...prev]);
    setSelectedId(id);
  };

  const handleDeleteDoc = (id: string) => {
    if (docs.length <= 1) return;
    const next = docs.filter((d) => d.id !== id);
    setDocs(next);
    if (selectedId === id) {
      setSelectedId(next[0].id);
    }
  };

  const insertSnippet = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      updateActiveDoc({ body: `${activeDoc.body}\n${snippet}` });
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const nextBody =
      activeDoc.body.slice(0, start) + snippet + activeDoc.body.slice(end);
    updateActiveDoc({ body: nextBody });
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + snippet.length, start + snippet.length);
    }, 20);
  };

  const handleExportLatex = () => {
    const tex = buildLatexSource(activeDoc);
    const blob = new Blob([tex], { type: "application/x-tex;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const slug = activeDoc.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48);
    a.download = `${slug || "manuscript"}.tex`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = () => {
    setViewMode("preview");
    setTimeout(() => {
      window.print();
    }, 150);
  };

  const handleReadManuscript = async () => {
    if (isSpeaking) {
      stopBrowserSpeech();
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current.currentTime = 0;
      }
      setIsSpeaking(false);
      return;
    }

    const excerpt = `${activeDoc.title}. ${activeDoc.abstractText}\n\n${activeDoc.body
      .replace(/^#{1,3}\s+/gm, "")
      .replace(/\$\$[\s\S]*?\$\$/g, "")
      .slice(0, 2600)}`;

    setTtsStatus(
      isFr ? "Synthèse vocale du manuscrit en cours..." : "Synthesizing manuscript audio..."
    );

    const res = await requestServerTts({
      language: activeDoc.language,
      voiceType: "female",
      text: excerpt.slice(0, 3500),
    });

    if (res.engine === "server-gemini" && res.audioUrl) {
      if (previewAudioUrl) URL.revokeObjectURL(previewAudioUrl);
      setPreviewAudioUrl(res.audioUrl);
      setIsSpeaking(true);
      setTtsStatus(
        isFr
          ? "Audio WAV serveur prêt pour ce manuscrit."
          : "Server WAV narration ready for this manuscript."
      );
      setTimeout(() => {
        previewAudioRef.current?.play().catch(() => setIsSpeaking(false));
      }, 60);
    } else {
      setIsSpeaking(true);
      setTtsStatus(
        isFr
          ? "Lecture locale via synthèse vocale du navigateur."
          : "Playing locally via browser speech synthesis."
      );
      speakWithBrowserFallback({
        language: activeDoc.language,
        voiceType: "female",
        text: excerpt.slice(0, 3500),
        onComplete: () => setIsSpeaking(false),
        onError: (msg) => {
          setIsSpeaking(false);
          setTtsStatus(msg);
        },
      });
    }
  };

  const scrollToHeading = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const renderPreviewContent = () => {
    const lines = activeDoc.body.split(/\r?\n/);
    const elements: React.ReactNode[] = [];
    let listItems: string[] = [];
    let headingIdx = 0;

    const flushList = (keyPrefix: number) => {
      if (listItems.length > 0) {
        elements.push(
          <ol
            key={`list-${keyPrefix}`}
            className="list-decimal pl-6 space-y-1.5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
          >
            {listItems.map((li, idx) => (
              <li key={idx}>{li}</li>
            ))}
          </ol>
        );
        listItems = [];
      }
    };

    lines.forEach((rawLine, lineIdx) => {
      const line = rawLine.trim();
      if (!line) {
        flushList(lineIdx);
        return;
      }

      const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
      if (headingMatch) {
        flushList(lineIdx);
        const hMeta = headings[headingIdx];
        headingIdx += 1;
        const level = headingMatch[1].length;
        const text = headingMatch[2].trim();
        const anchorId = hMeta?.id ?? `sec-${lineIdx}`;
        const num = hMeta?.numberLabel ?? "";

        if (level === 1) {
          elements.push(
            <h2
              key={anchorId}
              id={anchorId}
              className="text-lg font-semibold text-slate-900 dark:text-slate-100 pt-4 border-b border-slate-100 dark:border-slate-800 pb-1.5"
            >
              <span className="font-mono text-sm text-blue-700 dark:text-blue-400 mr-2 tabular-nums">
                {num}
              </span>
              {text}
            </h2>
          );
        } else if (level === 2) {
          elements.push(
            <h3
              key={anchorId}
              id={anchorId}
              className="text-base font-semibold text-slate-800 dark:text-slate-200 pt-2"
            >
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400 mr-2 tabular-nums">
                {num}
              </span>
              {text}
            </h3>
          );
        } else {
          elements.push(
            <h4
              key={anchorId}
              id={anchorId}
              className="text-sm font-semibold text-slate-700 dark:text-slate-300 pt-1"
            >
              <span className="font-mono text-xs text-slate-400 mr-2 tabular-nums">
                {num}
              </span>
              {text}
            </h4>
          );
        }
        return;
      }

      if (/^\d+\.\s+/.test(line)) {
        listItems.push(line.replace(/^\d+\.\s+/, ""));
        return;
      }

      flushList(lineIdx);

      if (line.startsWith("$$") && line.endsWith("$$")) {
        elements.push(
          <div
            key={`eq-${lineIdx}`}
            className="my-3 py-3 px-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs sm:text-sm text-slate-800 dark:text-slate-200 overflow-x-auto text-center"
          >
            {line.slice(2, -2).trim()}
          </div>
        );
        return;
      }

      elements.push(
        <p
          key={`p-${lineIdx}`}
          className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
        >
          {line}
        </p>
      );
    });

    flushList(lines.length);
    return elements;
  };

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="no-print flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between border-b border-slate-200 dark:border-slate-800 pb-5">
        <div className="space-y-1">
          <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
            {isFr
              ? "Éditeur scientifique · Remplace l'ancien module EPUB 3"
              : "Scientific Editor · Replaces legacy EPUB 3 module"}
          </div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {isFr
              ? "Rédaction structurée, Table des matières & Exports PDF / LaTeX"
              : "Structured Authoring, Automatic TOC & Scientific PDF / LaTeX Exports"}
          </h1>
        </div>

        <div className="flex items-center flex-wrap gap-2.5 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
            {(["split", "edit", "preview"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  viewMode === mode
                    ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                {mode === "split"
                  ? isFr
                    ? "Double volet"
                    : "Split"
                  : mode === "edit"
                    ? isFr
                      ? "Édition"
                      : "Edit"
                    : isFr
                      ? "Aperçu"
                      : "Preview"}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleReadManuscript}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            {isSpeaking ? <Square className="w-3.5 h-3.5 text-rose-600" /> : <Volume2 className="w-3.5 h-3.5 text-blue-600" />}
            <span>
              {isSpeaking
                ? isFr
                  ? "Arrêter"
                  : "Stop"
                : isFr
                  ? "Lire"
                  : "Read Aloud"}
            </span>
          </button>

          <button
            type="button"
            onClick={handleExportLatex}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isFr ? "Export LaTeX (.tex)" : "Export LaTeX (.tex)"}</span>
          </button>

          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{isFr ? "Export PDF scientifique" : "Export Scientific PDF"}</span>
          </button>
        </div>
      </div>

      {(ttsStatus || previewAudioUrl) && (
        <div className="no-print rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span className="text-xs text-slate-600 dark:text-slate-300">{ttsStatus}</span>
          {previewAudioUrl && (
            <audio
              ref={previewAudioRef}
              controls
              src={previewAudioUrl}
              onEnded={() => setIsSpeaking(false)}
              className="h-9 max-w-sm w-full"
            />
          )}
        </div>
      )}

      {/* Workspace Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Sidebar: Documents + Auto Table of Contents */}
        <aside className="no-print lg:col-span-3 space-y-5">
          {/* Document List */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-slate-500" />
                <span>{isFr ? "Manuscrits" : "Manuscripts"}</span>
              </h2>
              <button
                type="button"
                onClick={handleCreateDoc}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>{isFr ? "Nouveau" : "New"}</span>
              </button>
            </div>

            <div className="space-y-1.5">
              {docs.map((doc) => {
                const isSelected = doc.id === activeDoc.id;
                return (
                  <div
                    key={doc.id}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs transition-colors ${
                      isSelected
                        ? "bg-blue-50/70 dark:bg-blue-950/50 border-blue-200 dark:border-blue-900 text-slate-900 dark:text-slate-100"
                        : "bg-slate-50 dark:bg-slate-950 border-transparent text-slate-600 dark:text-slate-400 hover:border-slate-200 dark:hover:border-slate-800"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(doc.id)}
                      className="text-left flex-1 truncate font-medium cursor-pointer"
                    >
                      {doc.title}
                    </button>
                    {docs.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeleteDoc(doc.id)}
                        aria-label="Delete manuscript"
                        className="text-slate-400 hover:text-rose-600 shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Automatic Table of Contents */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-blue-600" />
                <span>{isFr ? "Table des matières auto" : "Automatic TOC"}</span>
              </h2>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {wordCount} {isFr ? "mots" : "words"}
              </span>
            </div>

            {headings.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isFr
                  ? "Ajoutez des titres #, ## ou ### pour générer la table des matières."
                  : "Add #, ##, or ### headings to populate the table of contents."}
              </p>
            ) : (
              <nav className="space-y-1">
                {headings.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => scrollToHeading(h.id)}
                    style={{ paddingLeft: `${(h.level - 1) * 12 + 8}px` }}
                    className="w-full text-left py-1.5 pr-2 rounded-md text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-baseline gap-2 cursor-pointer"
                  >
                    <span className="font-mono text-blue-700 dark:text-blue-400 tabular-nums shrink-0">
                      {h.numberLabel}
                    </span>
                    <span className="truncate">{h.text}</span>
                  </button>
                ))}
              </nav>
            )}
          </div>
        </aside>

        {/* Main Editor & Scientific Preview Area */}
        <div className="lg:col-span-9 space-y-5">
          {/* Metadata Form */}
          <div className="no-print bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2 space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {isFr ? "Titre du manuscrit" : "Manuscript Title"}
              </label>
              <input
                type="text"
                value={activeDoc.title}
                onChange={(e) => updateActiveDoc({ title: e.target.value })}
                className="w-full px-3 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {isFr ? "Auteurs" : "Authors"}
              </label>
              <input
                type="text"
                value={activeDoc.authors}
                onChange={(e) => updateActiveDoc({ authors: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {isFr ? "Affiliation & Laboratoire" : "Affiliation"}
              </label>
              <input
                type="text"
                value={activeDoc.affiliation}
                onChange={(e) => updateActiveDoc({ affiliation: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="md:col-span-2 space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {isFr ? "Résumé (Abstract)" : "Abstract"}
              </label>
              <textarea
                rows={2}
                value={activeDoc.abstractText}
                onChange={(e) => updateActiveDoc({ abstractText: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Split Editor + Live Preview */}
          <div
            className={`grid gap-6 ${
              viewMode === "split" ? "grid-cols-1 xl:grid-cols-2" : "grid-cols-1"
            }`}
          >
            {viewMode !== "preview" && (
              <div className="no-print bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
                <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex-wrap">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => insertSnippet("\n# Section\n")}
                      className="px-2 py-1 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 cursor-pointer"
                    >
                      H1
                    </button>
                    <button
                      type="button"
                      onClick={() => insertSnippet("\n## Sous-section\n")}
                      className="px-2 py-1 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 cursor-pointer"
                    >
                      H2
                    </button>
                    <button
                      type="button"
                      onClick={() => insertSnippet("\n$$L = 20 \\log_{10}(x)$$\n")}
                      className="px-2 py-1 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 cursor-pointer"
                    >
                      $$...$$
                    </button>
                    <button
                      type="button"
                      onClick={() => insertSnippet("\n1. Élément de protocole\n")}
                      className="px-2 py-1 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 cursor-pointer"
                    >
                      1. List
                    </button>
                  </div>

                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeSampleFigure}
                      onChange={(e) => setIncludeSampleFigure(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600"
                    />
                    <span>{isFr ? "Inclure Figure 1" : "Include Figure 1"}</span>
                  </label>
                </div>

                <textarea
                  ref={textareaRef}
                  value={activeDoc.body}
                  onChange={(e) => updateActiveDoc({ body: e.target.value })}
                  rows={20}
                  className="w-full flex-1 p-4 font-mono text-xs sm:text-sm leading-relaxed bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none resize-y"
                />
              </div>
            )}

            {viewMode !== "edit" && (
              <article className="print-only-container bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-6">
                <header className="space-y-3 border-b border-slate-200 dark:border-slate-800 pb-6">
                  <div className="flex items-center justify-between text-xs font-mono text-slate-500 dark:text-slate-400">
                    <span>EduSwatt Scientific Monograph</span>
                    <span className="tabular-nums">{activeDoc.updatedAt}</span>
                  </div>
                  <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 leading-snug">
                    {activeDoc.title}
                  </h1>
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    {activeDoc.authors}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {activeDoc.affiliation}
                  </p>
                </header>

                {/* Abstract */}
                <section className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {isFr ? "Résumé" : "Abstract"}
                  </div>
                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    {activeDoc.abstractText}
                  </p>
                  <div className="pt-1 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold">{isFr ? "Mots-clés : " : "Keywords: "}</span>
                    {activeDoc.keywords}
                  </div>
                </section>

                {/* Auto TOC Block inside Printable Document */}
                {headings.length > 0 && (
                  <section className="space-y-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                      <FileCode2 className="w-3.5 h-3.5 text-blue-600" />
                      <span>{isFr ? "Table des matières" : "Table of Contents"}</span>
                    </div>
                    <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                      {headings.map((h) => (
                        <li
                          key={`toc-doc-${h.id}`}
                          style={{ paddingLeft: `${(h.level - 1) * 14}px` }}
                          className="flex items-baseline gap-2"
                        >
                          <span className="font-mono text-slate-500 tabular-nums">
                            {h.numberLabel}
                          </span>
                          <span>{h.text}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {includeSampleFigure && (
                  <figure className="space-y-2 rounded-lg border border-slate-200 dark:border-slate-800 p-3 bg-slate-50 dark:bg-slate-950">
                    <img
                      src={SAMPLE_LAB_IMAGE_PATH}
                      alt="Acoustic laboratory workstation reference"
                      referrerPolicy="no-referrer"
                      className="w-full h-52 object-cover rounded-md"
                    />
                    <figcaption className="text-xs text-slate-600 dark:text-slate-400">
                      {isFr
                        ? "Figure 1 : Banc de captation acoustique et contrôle analogique de référence."
                        : "Figure 1: Reference acoustic capture bench and analog VU metering."}
                    </figcaption>
                  </figure>
                )}

                <div className="space-y-4">{renderPreviewContent()}</div>
              </article>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
