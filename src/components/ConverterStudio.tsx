import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Download,
  FileImage,
  FileText,
  Info,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { formatBytes, Translations } from '../i18n/translations';
import { studioApi } from '../services/api';
import { UploadedFile } from '../types/studio';
import { FileDropzone } from './FileDropzone';

interface ConverterStudioProps {
  t: Translations;
  defaultOcrLanguages: string[];
  onOperationCompleted: () => void;
}

type ConverterMode = 'pdf-to-images' | 'images-to-pdf' | 'pdf-to-doc' | 'text-convert';

export function ConverterStudio({
  t,
  defaultOcrLanguages,
  onOperationCompleted,
}: ConverterStudioProps) {
  const [mode, setMode] = useState<ConverterMode>('pdf-to-images');
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [pdfInspection, setPdfInspection] = useState<{
    pageCount: number;
    hasSelectableText: boolean;
    isScannedLikely: boolean;
    extractedPreview: string;
    characterCount: number;
  } | null>(null);

  // Options
  const [imgFormat, setImgFormat] = useState<'png' | 'jpg'>('png');
  const [dpi, setDpi] = useState(150);
  const [pdfDocTarget, setPdfDocTarget] = useState<'txt' | 'docx'>('txt');
  const [forceOcr, setForceOcr] = useState(false);
  const [ocrLangs, setOcrLangs] = useState<string[]>(
    defaultOcrLanguages?.length ? defaultOcrLanguages : ['fra', 'eng']
  );
  const [textTarget, setTextTarget] = useState<'txt' | 'md' | 'html' | 'docx'>('docx');
  const [pdfOutputName, setPdfOutputName] = useState('document_eduswatt');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultImages, setResultImages] = useState<Array<{ filename: string; sizeBytes: number; url: string }>>([]);
  const [resultSingle, setResultSingle] = useState<{
    outputFilename: string;
    outputUrl: string;
    text?: string;
    warning?: string;
    usedOcr?: boolean;
    pageCount?: number;
  } | null>(null);

  const selectedFile = files.find((f) => f.fileId === selectedId) || null;

  useEffect(() => {
    setPdfInspection(null);
    if (!selectedFile || selectedFile.ext !== 'pdf') return;
    void studioApi
      .inspectPdf(selectedFile.fileId)
      .then(({ inspection }) => setPdfInspection(inspection))
      .catch(() => {
        // Handled on execution
      });
  }, [selectedFile]);

  const handleConvert = async () => {
    setError(null);
    setResultImages([]);
    setResultSingle(null);
    setBusy(true);
    try {
      if (mode === 'pdf-to-images') {
        if (!selectedFile) throw new Error('Importez et sélectionnez un fichier PDF.');
        const res = await studioApi.pdfToImages(selectedFile.fileId, imgFormat, dpi);
        setResultImages(res.images);
      } else if (mode === 'images-to-pdf') {
        if (files.length === 0) throw new Error('Importez au moins une image.');
        const res = await studioApi.imagesToPdf(
          files.map((f) => f.fileId),
          pdfOutputName
        );
        setResultSingle({
          outputFilename: res.outputFilename,
          outputUrl: res.outputUrl,
          pageCount: res.pageCount,
        });
      } else if (mode === 'pdf-to-doc') {
        if (!selectedFile) throw new Error('Importez et sélectionnez un fichier PDF.');
        const res = await studioApi.pdfToDoc({
          fileId: selectedFile.fileId,
          targetFormat: pdfDocTarget,
          forceOcr,
          ocrLanguages: ocrLangs,
        });
        setResultSingle({
          outputFilename: res.outputFilename,
          outputUrl: res.outputUrl,
          text: res.text,
          warning: res.warning,
          usedOcr: res.usedOcr,
          pageCount: res.pageCount,
        });
      } else if (mode === 'text-convert') {
        if (!selectedFile) throw new Error('Importez un fichier TXT, MD, HTML ou DOCX.');
        const res = await studioApi.convertTextDoc(selectedFile.fileId, textTarget);
        setResultSingle({
          outputFilename: res.outputFilename,
          outputUrl: res.outputUrl,
          text: res.preview,
        });
      }
      onOperationCompleted();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            {t.nav.converter} de documents
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            PDF ↔ Images, extraction texte ou OCR sur PDF numérisés, et conversion DOCX / TXT / MD / HTML
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-800">
          {[
            { id: 'pdf-to-images', label: 'PDF → Images', icon: FileImage },
            { id: 'images-to-pdf', label: 'Images → PDF', icon: FileText },
            { id: 'pdf-to-doc', label: 'PDF → TXT / DOCX', icon: RefreshCw },
            { id: 'text-convert', label: 'DOCX / TXT / MD / HTML', icon: FileText },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setMode(id as ConverterMode);
                setFiles([]);
                setSelectedId(null);
                setResultImages([]);
                setResultSingle(null);
                setError(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                mode === id
                  ? 'bg-white text-cyan-700 shadow-xs dark:bg-slate-900 dark:text-cyan-400'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      <FileDropzone
        accept={
          mode === 'images-to-pdf'
            ? 'image/*,.bmp,.tiff,.webp'
            : mode === 'text-convert'
            ? '.txt,.md,.html,.htm,.docx,.csv'
            : '.pdf'
        }
        multiple={mode === 'images-to-pdf'}
        onFilesImported={(imported) => {
          if (mode === 'images-to-pdf') {
            setFiles((prev) => [...prev, ...imported]);
          } else {
            setFiles(imported.slice(0, 1));
          }
          if (imported[0]) setSelectedId(imported[0].fileId);
          setError(null);
        }}
        t={t}
        helperText={
          mode === 'images-to-pdf'
            ? 'Importez une ou plusieurs images à assembler dans un fichier PDF unique'
            : mode === 'text-convert'
            ? 'Formats acceptés : DOCX, TXT, MD, HTML'
            : 'Importez un document PDF (texte natif ou document scanné)'
        }
      />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-5">
          {/* Selected File & PDF Diagnostic */}
          {selectedFile && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
              <p className="font-semibold text-slate-900 dark:text-white">
                {mode === 'images-to-pdf'
                  ? `${files.length} image(s) prête(s) à assembler`
                  : selectedFile.originalName}
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                {formatBytes(selectedFile.sizeBytes)}
              </p>

              {pdfInspection && (
                <div
                  className={`mt-3 rounded-lg border p-3 ${
                    pdfInspection.hasSelectableText
                      ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200'
                      : 'border-amber-200 bg-amber-50/70 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200'
                  }`}
                >
                  <p className="font-semibold">
                    {pdfInspection.pageCount} page(s) ·{' '}
                    {pdfInspection.hasSelectableText
                      ? 'PDF avec texte sélectionnable détecté'
                      : 'PDF numérisé (pages images sans texte sélectionnable)'}
                  </p>
                  <p className="mt-1 text-[11px]">
                    {pdfInspection.hasSelectableText
                      ? `${pdfInspection.characterCount} caractères détectés. Extraction directe possible.`
                      : 'Le pipeline OCR local (Ghostscript + Tesseract) sera utilisé automatiquement.'}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Parameters */}
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              {t.common.parameters}
            </h2>

            {mode === 'pdf-to-images' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Format image</label>
                  <select
                    value={imgFormat}
                    onChange={(e) => setImgFormat(e.target.value as 'png' | 'jpg')}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="png">PNG (Haute netteté)</option>
                    <option value="jpg">JPG (Léger)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium">Résolution (DPI)</label>
                  <select
                    value={dpi}
                    onChange={(e) => setDpi(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value={100}>100 DPI (Aperçu rapide)</option>
                    <option value={150}>150 DPI (Standard)</option>
                    <option value={220}>220 DPI (Haute qualité)</option>
                    <option value={300}>300 DPI (Impression)</option>
                  </select>
                </div>
              </div>
            )}

            {mode === 'images-to-pdf' && (
              <div>
                <label className="mb-1 block font-medium">Nom du PDF généré</label>
                <input
                  type="text"
                  value={pdfOutputName}
                  onChange={(e) => setPdfOutputName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            )}

            {mode === 'pdf-to-doc' && (
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block font-medium">Format de sortie</label>
                  <select
                    value={pdfDocTarget}
                    onChange={(e) => setPdfDocTarget(e.target.value as 'txt' | 'docx')}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="txt">Texte brut (.txt)</option>
                    <option value="docx">Document Word (.docx)</option>
                  </select>
                </div>

                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={forceOcr}
                    onChange={(e) => setForceOcr(e.target.checked)}
                    className="accent-cyan-600"
                  />
                  <span>Forcer l’OCR local sur toutes les pages</span>
                </label>

                <div className="flex flex-wrap gap-2">
                  {[
                    { code: 'fra', label: 'Français' },
                    { code: 'eng', label: 'Anglais' },
                    { code: 'ara', label: 'Arabe' },
                  ].map((l) => (
                    <label key={l.code} className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={ocrLangs.includes(l.code)}
                        onChange={() =>
                          setOcrLangs((prev) =>
                            prev.includes(l.code)
                              ? prev.filter((x) => x !== l.code)
                              : [...prev, l.code]
                          )
                        }
                        className="accent-cyan-600"
                      />
                      <span>{l.label}</span>
                    </label>
                  ))}
                </div>

                <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-600" />
                  <span>
                    Les tableaux complexes, formules mathématiques et mises en page multi-colonnes sont convertis en texte séquentiel sans garantie de mise en page identique.
                  </span>
                </div>
              </div>
            )}

            {mode === 'text-convert' && (
              <div>
                <label className="mb-1 block font-medium">Format cible</label>
                <select
                  value={textTarget}
                  onChange={(e) => setTextTarget(e.target.value as typeof textTarget)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="docx">Word (.docx)</option>
                  <option value="txt">Texte brut (.txt)</option>
                  <option value="md">Markdown (.md)</option>
                  <option value="html">Page Web (.html)</option>
                </select>
              </div>
            )}

            <button
              type="button"
              disabled={files.length === 0 || busy}
              onClick={() => void handleConvert()}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-cyan-700 disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              <span>{t.common.process}</span>
            </button>

            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
          </div>
        </div>

        {/* Right: Results */}
        <div className="space-y-4 xl:col-span-7">
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="mb-3 font-display text-sm font-bold text-slate-900 dark:text-white">
              {t.common.result}
            </h2>

            {resultImages.length === 0 && !resultSingle ? (
              <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/40">
                Les fichiers convertis et aperçus apparaîtront ici.
              </div>
            ) : resultImages.length > 0 ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {resultImages.map((img) => (
                  <div
                    key={img.filename}
                    className="space-y-2 rounded-lg border border-slate-200 p-2.5 dark:border-slate-800"
                  >
                    <img
                      src={img.url}
                      alt={img.filename}
                      className="h-40 w-full rounded bg-slate-100 object-contain dark:bg-slate-950"
                    />
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-mono text-[11px]">{img.filename}</span>
                      <a
                        href={`${img.url}?download=1`}
                        download={img.filename}
                        className="inline-flex items-center gap-1 rounded bg-cyan-600 px-2.5 py-1 font-semibold text-white hover:bg-cyan-700 shrink-0"
                      >
                        <Download className="h-3 w-3" />
                        <span>{formatBytes(img.sizeBytes)}</span>
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            ) : resultSingle ? (
              <div className="space-y-3">
                {resultSingle.warning && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{resultSingle.warning}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3.5 dark:border-emerald-900/50 dark:bg-emerald-950/30">
                  <div className="text-xs">
                    <p className="font-bold text-emerald-900 dark:text-emerald-200">
                      {resultSingle.outputFilename}
                    </p>
                    <p className="text-emerald-800 dark:text-emerald-300">
                      {resultSingle.pageCount ? `${resultSingle.pageCount} page(s) · ` : ''}
                      {resultSingle.usedOcr ? 'Extrait par OCR local' : 'Conversion terminée'}
                    </p>
                  </div>
                  <a
                    href={`${resultSingle.outputUrl}?download=1`}
                    download={resultSingle.outputFilename}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <Download className="h-4 w-4" />
                    <span>{t.common.download}</span>
                  </a>
                </div>

                {resultSingle.text && (
                  <textarea
                    readOnly
                    value={resultSingle.text}
                    rows={10}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950"
                  />
                )}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
