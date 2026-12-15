import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Download,
  FileAudio,
  Headphones,
  Play,
  ShieldCheck,
  Square,
  Volume2,
  WifiOff,
} from "lucide-react";
import {
  FULL_SYNTHESIS_DIALOGUE,
  FULL_SYNTHESIS_MONOLOGUE,
  REMOVED_ITEMS_SYNTHESIS,
  VERIFIED_SAFEGUARDS,
} from "../data/synthesisContent";
import type { AppSection, UiLanguage, VoiceMode } from "../types";
import {
  fetchTtsStatus,
  requestServerTts,
  speakWithBrowserFallback,
  stopBrowserSpeech,
  type ServerDialogueTurn,
  type ServerTtsStatus,
} from "../utils/ttsClient";

interface HelpSynthesisViewProps {
  uiLang: UiLanguage;
  onNavigate: (section: AppSection, subTab?: string) => void;
}

type SynthesisScope = "full" | "epub3" | "media-studio" | "id-photo" | "otp-download" | "custom";

export const HelpSynthesisView: React.FC<HelpSynthesisViewProps> = ({
  uiLang,
  onNavigate,
}) => {
  const [subTab, setSubTab] = useState<"synthesis" | "safeguards">("synthesis");
  const [ttsLang, setTtsLang] = useState<UiLanguage>(uiLang);
  const [voiceMode, setVoiceMode] = useState<VoiceMode>("dialogue");
  const [scope, setScope] = useState<SynthesisScope>("full");
  const [customText, setCustomText] = useState<string>(
    uiLang === "fr"
      ? "Marc: Bonjour Claire, cette synthèse vocale valide la lecture bilingue en français et en anglais.\nClaire: Exactement, et en cas d'absence de connexion, le navigateur prend automatiquement le relais."
      : "Marcus: Hello Claire, this voice synthesis validates bilingual narration in French and English.\nClaire: Exactly, and whenever offline, the browser seamlessly takes over."
  );

  const [simulateOffline, setSimulateOffline] = useState(false);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeEngine, setActiveEngine] = useState<"idle" | "server-gemini" | "browser-fallback">("idle");
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [activeDialogueIndex, setActiveDialogueIndex] = useState<number>(-1);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [wavBlob, setWavBlob] = useState<Blob | null>(null);
  const [lastSynthSignature, setLastSynthSignature] = useState<string>("");

  const [serverStatus, setServerStatus] = useState<ServerTtsStatus | null>(null);
  const [otpProbeResult, setOtpProbeResult] = useState<{ status: number; body: string } | null>(null);
  const [isProbingOtp, setIsProbingOtp] = useState(false);

  const audioElRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    setTtsLang(uiLang);
  }, [uiLang]);

  useEffect(() => {
    fetchTtsStatus()
      .then((st) => setServerStatus(st))
      .catch(() => setServerStatus(null));

    return () => {
      stopBrowserSpeech();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (audioUrl) {
        URL.revokeObjectURL(audioUrl);
      }
    };
  }, [audioUrl]);

  const activeTextPayload = useMemo((): {
    text: string;
    dialogueTurns?: ServerDialogueTurn[];
  } => {
    if (scope === "custom") {
      return { text: customText.trim() };
    }

    if (scope === "full") {
      if (voiceMode === "dialogue") {
        const turns: ServerDialogueTurn[] = FULL_SYNTHESIS_DIALOGUE.map((line) => ({
          speaker: line.speaker,
          text: ttsLang === "fr" ? line.textFr : line.textEn,
        }));
        const joined = turns
          .map(
            (t) =>
              `${t.speaker === "male" ? (ttsLang === "fr" ? "Marc" : "Marcus") : "Claire"}: ${t.text}`
          )
          .join("\n");
        return { text: joined, dialogueTurns: turns };
      }
      return { text: FULL_SYNTHESIS_MONOLOGUE[ttsLang] };
    }

    const found = REMOVED_ITEMS_SYNTHESIS.find((item) => item.id === scope);
    if (!found) {
      return { text: FULL_SYNTHESIS_MONOLOGUE[ttsLang] };
    }

    const title = ttsLang === "fr" ? found.titleFr : found.titleEn;
    const summary = ttsLang === "fr" ? found.summaryFr : found.summaryEn;

    if (voiceMode === "dialogue") {
      const turns: ServerDialogueTurn[] = [
        {
          speaker: "female",
          text:
            ttsLang === "fr"
              ? `Point ${found.indexLabel} : ${title}.`
              : `Item ${found.indexLabel}: ${title}.`,
        },
        {
          speaker: "male",
          text: summary,
        },
      ];
      return {
        text: turns.map((t) => t.text).join("\n"),
        dialogueTurns: turns,
      };
    }

    return { text: `${title}. ${summary}` };
  }, [scope, customText, voiceMode, ttsLang]);

  const currentSignature = `${ttsLang}:${voiceMode}:${scope}:${activeTextPayload.text}`;

  const stopAllPlayback = () => {
    stopBrowserSpeech();
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.currentTime = 0;
    }
    setIsPlaying(false);
    setActiveDialogueIndex(-1);
  };

  const runBrowserFallback = (reason?: string) => {
    setActiveEngine("browser-fallback");
    setStatusMessage(
      reason
        ? ttsLang === "fr"
          ? `Mode hors ligne de secours actif (${reason}). Lecture via la synthèse vocale du navigateur.`
          : `Offline fallback active (${reason}). Playing via local browser speech synthesis.`
        : ttsLang === "fr"
          ? "Lecture locale via la synthèse vocale du navigateur."
          : "Playing locally via browser speech synthesis."
    );
    setIsPlaying(true);

    speakWithBrowserFallback({
      language: ttsLang,
      voiceType: voiceMode,
      text: activeTextPayload.text,
      dialogueTurns: activeTextPayload.dialogueTurns,
      onTurnChange: (idx) => setActiveDialogueIndex(idx),
      onComplete: () => {
        setIsPlaying(false);
        setActiveDialogueIndex(-1);
      },
      onError: (errMsg) => {
        setIsPlaying(false);
        setStatusMessage(errMsg);
      },
    });
  };

  const handlePlay = async (overrideScope?: SynthesisScope) => {
    const targetScope = overrideScope ?? scope;
    if (overrideScope) {
      setScope(overrideScope);
    }

    stopAllPlayback();

    let payloadToSpeak = activeTextPayload;
    if (overrideScope && overrideScope !== scope) {
      const found = REMOVED_ITEMS_SYNTHESIS.find((item) => item.id === overrideScope);
      if (found) {
        const title = ttsLang === "fr" ? found.titleFr : found.titleEn;
        const summary = ttsLang === "fr" ? found.summaryFr : found.summaryEn;
        payloadToSpeak =
          voiceMode === "dialogue"
            ? {
                text: `${title}\n${summary}`,
                dialogueTurns: [
                  {
                    speaker: "female",
                    text: ttsLang === "fr" ? `Point ${found.indexLabel} : ${title}.` : `Item ${found.indexLabel}: ${title}.`,
                  },
                  { speaker: "male", text: summary },
                ],
              }
            : { text: `${title}. ${summary}` };
      }
    }

    if (payloadToSpeak.text.length < 2 || payloadToSpeak.text.length > 3500) {
      setStatusMessage(
        ttsLang === "fr"
          ? "Le texte doit contenir entre 2 et 3500 caractères."
          : "Text must be between 2 and 3500 characters."
      );
      return;
    }

    const sig = `${ttsLang}:${voiceMode}:${targetScope}:${payloadToSpeak.text}`;

    if (simulateOffline || (typeof navigator !== "undefined" && !navigator.onLine)) {
      if (voiceMode === "dialogue" && !payloadToSpeak.dialogueTurns) {
        runBrowserFallback(ttsLang === "fr" ? "Mode hors ligne simulé" : "Simulated offline mode");
        return;
      }
      setActiveEngine("browser-fallback");
      setStatusMessage(
        ttsLang === "fr"
          ? "Mode hors ligne de secours actif — synthèse vocale locale du navigateur."
          : "Offline fallback active — local browser speech synthesis."
      );
      setIsPlaying(true);
      speakWithBrowserFallback({
        language: ttsLang,
        voiceType: voiceMode,
        text: payloadToSpeak.text,
        dialogueTurns: payloadToSpeak.dialogueTurns,
        onTurnChange: (idx) => setActiveDialogueIndex(idx),
        onComplete: () => {
          setIsPlaying(false);
          setActiveDialogueIndex(-1);
        },
        onError: (msg) => {
          setIsPlaying(false);
          setStatusMessage(msg);
        },
      });
      return;
    }

    // Reuse cached server WAV if exact same selection was already synthesized
    if (audioUrl && wavBlob && lastSynthSignature === sig && audioElRef.current) {
      setActiveEngine("server-gemini");
      setIsPlaying(true);
      audioElRef.current.play().catch(() => runBrowserFallback("Audio autoplay blocked"));
      return;
    }

    setIsSynthesizing(true);
    setStatusMessage(
      ttsLang === "fr"
        ? "Synthèse audio WAV en cours côté serveur..."
        : "Synthesizing server-side WAV audio..."
    );

    const res = await requestServerTts({
      language: ttsLang,
      voiceType: voiceMode,
      text: payloadToSpeak.text,
      dialogueTurns: payloadToSpeak.dialogueTurns,
    });

    setIsSynthesizing(false);

    if (res.engine === "server-gemini" && res.audioUrl && res.wavBlob) {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      setAudioUrl(res.audioUrl);
      setWavBlob(res.wavBlob);
      setLastSynthSignature(sig);
      setActiveEngine("server-gemini");
      setStatusMessage(
        ttsLang === "fr"
          ? `Audio WAV 24 kHz généré (${res.model ?? "Gemini TTS"}). Export .wav prêt.`
          : `24 kHz WAV audio generated (${res.model ?? "Gemini TTS"}). Ready for .wav export.`
      );
      setIsPlaying(true);
      setTimeout(() => {
        audioElRef.current?.play().catch(() => {
          setIsPlaying(false);
        });
      }, 60);
    } else {
      setActiveEngine("browser-fallback");
      setStatusMessage(
        ttsLang === "fr"
          ? `Bascule automatique sur le mode hors ligne de secours (${res.fallbackReason ?? "clé serveur indisponible"}).`
          : `Automatically switched to offline browser fallback (${res.fallbackReason ?? "server key unavailable"}).`
      );
      setIsPlaying(true);
      speakWithBrowserFallback({
        language: ttsLang,
        voiceType: voiceMode,
        text: payloadToSpeak.text,
        dialogueTurns: payloadToSpeak.dialogueTurns,
        onTurnChange: (idx) => setActiveDialogueIndex(idx),
        onComplete: () => {
          setIsPlaying(false);
          setActiveDialogueIndex(-1);
        },
        onError: (msg) => {
          setIsPlaying(false);
          setStatusMessage(msg);
        },
      });
    }
  };

  const triggerWavDownload = (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `eduswatt-${ttsLang}-${voiceMode}-${scope}.wav`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportWav = async () => {
    if (wavBlob && lastSynthSignature === currentSignature) {
      triggerWavDownload(wavBlob);
      return;
    }

    if (simulateOffline || (typeof navigator !== "undefined" && !navigator.onLine)) {
      setStatusMessage(
        ttsLang === "fr"
          ? "L'export fichier .wav nécessite la synthèse serveur en ligne ; la lecture vocale directe reste active hors ligne."
          : "Exporting a .wav file requires online server synthesis; direct read-aloud remains active offline."
      );
      return;
    }

    setIsSynthesizing(true);
    setStatusMessage(
      ttsLang === "fr"
        ? "Préparation de l'export audio .wav côté serveur..."
        : "Preparing server-side .wav audio export..."
    );

    const res = await requestServerTts({
      language: ttsLang,
      voiceType: voiceMode,
      text: activeTextPayload.text,
      dialogueTurns: activeTextPayload.dialogueTurns,
    });

    setIsSynthesizing(false);

    if (res.engine === "server-gemini" && res.wavBlob && res.audioUrl) {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      setAudioUrl(res.audioUrl);
      setWavBlob(res.wavBlob);
      setLastSynthSignature(currentSignature);
      setActiveEngine("server-gemini");
      triggerWavDownload(res.wavBlob);
      setStatusMessage(
        ttsLang === "fr"
          ? "Fichier audio .wav téléchargé."
          : "Audio .wav file downloaded."
      );
    } else {
      setStatusMessage(
        ttsLang === "fr"
          ? `Export .wav serveur indisponible (${res.fallbackReason ?? "hors ligne"}). Utilisez Lire à voix haute pour la synthèse locale.`
          : `Server .wav export unavailable (${res.fallbackReason ?? "offline"}). Use Read Aloud for local browser synthesis.`
      );
    }
  };

  const handleProbeOtpRoute = async () => {
    setIsProbingOtp(true);
    try {
      const response = await fetch("/api/download/otp");
      const text = await response.text();
      setOtpProbeResult({ status: response.status, body: text });
    } catch {
      setOtpProbeResult({ status: 0, body: "Network error" });
    } finally {
      setIsProbingOtp(false);
    }
  };

  const isFr = uiLang === "fr";

  return (
    <div className="space-y-8">
      {/* Header & Sub-tab Switch */}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between border-b border-slate-200 dark:border-slate-800 pb-6">
        <div className="space-y-1.5 max-w-3xl">
          <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
            {isFr
              ? "Aide & Exemples · Synthèse & Voix haute (FR / EN)"
              : "Help & Examples · Summary & Read Aloud (FR / EN)"}
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {isFr
              ? "Synthèse des éléments retirés & Lecture à voix haute"
              : "Summary of Removed Items & Bilingual Read Aloud"}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {isFr
              ? "Textes écrits complets en français et en anglais, narration Voix Homme, Voix Femme ou Dialogue Homme & Femme avec export audio .wav et bascule automatique hors ligne."
              : "Complete French and English written records with Male, Female, and Male & Female Dialogue voices, .wav export, and automatic browser offline fallback."}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg self-start shrink-0">
          <button
            type="button"
            onClick={() => setSubTab("synthesis")}
            className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === "synthesis"
                ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            {isFr ? "Synthèse & Voix haute" : "Summary & Read Aloud"}
          </button>
          <button
            type="button"
            onClick={() => setSubTab("safeguards")}
            className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === "safeguards"
                ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            {isFr ? "Garanties & Diagnostics" : "Safeguards & Diagnostics"}
          </button>
        </div>
      </div>

      {subTab === "synthesis" ? (
        <div className="space-y-8">
          {/* Read Aloud Studio Control Console */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-900 flex items-center justify-center text-blue-700 dark:text-blue-400 shrink-0">
                  <Headphones className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {isFr
                      ? "Studio de lecture à voix haute & Export .wav"
                      : "Read-Aloud Voice Studio & .wav Export"}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {ttsLang === "fr"
                      ? "Validation langue / voix / taille côté serveur · Limite IP · Secours navigateur"
                      : "Server-side language / voice / size validation · IP rate limit · Browser fallback"}
                  </p>
                </div>
              </div>

              <label className="inline-flex items-center gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={simulateOffline}
                  onChange={(e) => setSimulateOffline(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
                <WifiOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>
                  {isFr
                    ? "Simuler mode hors ligne (secours navigateur)"
                    : "Simulate offline mode (browser fallback)"}
                </span>
              </label>
            </div>

            {/* Selectors Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Language Selector */}
              <div className="space-y-2">
                <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isFr ? "Langue de lecture" : "Narration Language"}
                </span>
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setTtsLang("fr")}
                    className={`py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      ttsLang === "fr"
                        ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
                    }`}
                  >
                    Français (FR)
                  </button>
                  <button
                    type="button"
                    onClick={() => setTtsLang("en")}
                    className={`py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      ttsLang === "en"
                        ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
                    }`}
                  >
                    English (EN)
                  </button>
                </div>
              </div>

              {/* Voice Selector */}
              <div className="space-y-2 md:col-span-2">
                <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isFr ? "Mode vocal" : "Voice Selection"}
                </span>
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setVoiceMode("male")}
                    className={`py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate cursor-pointer ${
                      voiceMode === "male"
                        ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
                    }`}
                  >
                    {isFr ? "Voix Homme" : "Male Voice"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setVoiceMode("female")}
                    className={`py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate cursor-pointer ${
                      voiceMode === "female"
                        ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
                    }`}
                  >
                    {isFr ? "Voix Femme" : "Female Voice"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setVoiceMode("dialogue")}
                    className={`py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate cursor-pointer ${
                      voiceMode === "dialogue"
                        ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
                    }`}
                  >
                    {isFr ? "Dialogue Homme & Femme" : "Male & Female Dialogue"}
                  </button>
                </div>
              </div>
            </div>

            {/* Scope + Action Row */}
            <div className="flex flex-col lg:flex-row lg:items-center gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2 flex-wrap flex-1">
                {(
                  [
                    { id: "full", labelFr: "Synthèse complète", labelEn: "Full Summary" },
                    { id: "epub3", labelFr: "01. EPUB 3", labelEn: "01. EPUB 3" },
                    { id: "media-studio", labelFr: "02. Studio Média", labelEn: "02. Media Studio" },
                    { id: "id-photo", labelFr: "03. Photo ID", labelEn: "03. ID Photo" },
                    { id: "otp-download", labelFr: "04. Route OTP", labelEn: "04. OTP Route" },
                    { id: "custom", labelFr: "Texte personnalisé", labelEn: "Custom Script" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setScope(item.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                      scope === item.id
                        ? "bg-blue-700 text-white border-blue-700"
                        : "bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-300"
                    }`}
                  >
                    {isFr ? item.labelFr : item.labelEn}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-3 shrink-0">
                {isPlaying ? (
                  <button
                    type="button"
                    onClick={stopAllPlayback}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>{isFr ? "Arrêter la lecture" : "Stop Playback"}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isSynthesizing}
                    onClick={() => handlePlay()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>
                      {isSynthesizing
                        ? isFr
                          ? "Synthèse en cours..."
                          : "Synthesizing..."
                        : isFr
                          ? "Lire à voix haute"
                          : "Read Aloud"}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={isSynthesizing}
                  onClick={handleExportWav}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isFr ? "Exporter audio .wav" : "Export .wav Audio"}</span>
                </button>
              </div>
            </div>

            {/* Custom Text Input if custom scope selected */}
            {scope === "custom" && (
              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    {voiceMode === "dialogue"
                      ? isFr
                        ? "Utilisez les préfixes « Marc: » et « Claire: » par ligne pour diriger le dialogue."
                        : "Prefix lines with 'Marcus:' and 'Claire:' to direct dual-speaker turns."
                      : isFr
                        ? "Saisissez le texte à lire ou exporter en .wav"
                        : "Enter text to narrate or export as .wav"}
                  </span>
                  <span className="font-mono tabular-nums">
                    {customText.length} / 3500
                  </span>
                </div>
                <textarea
                  value={customText}
                  onChange={(e) => setCustomText(e.target.value)}
                  rows={4}
                  maxLength={3500}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            )}

            {/* Playback & Engine Feedback Area */}
            {(statusMessage || audioUrl) && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <Volume2
                      className={`w-4 h-4 shrink-0 ${
                        activeEngine === "server-gemini"
                          ? "text-teal-600 dark:text-teal-400"
                          : "text-amber-600 dark:text-amber-400"
                      }`}
                    />
                    <span>{statusMessage}</span>
                  </div>
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {activeEngine === "server-gemini"
                      ? "WAV 24 kHz · 16-bit PCM"
                      : activeEngine === "browser-fallback"
                        ? "Web Speech Fallback"
                        : ""}
                  </span>
                </div>

                {audioUrl && (
                  <audio
                    ref={audioElRef}
                    controls
                    src={audioUrl}
                    onPlay={() => setIsPlaying(true)}
                    onPause={() => setIsPlaying(false)}
                    onEnded={() => setIsPlaying(false)}
                    className="w-full h-10"
                  />
                )}
              </div>
            )}
          </section>

          {/* 4 Removed Items Synthesis Grid (Written Texts FR / EN) */}
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-2">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {isFr
                  ? "Synthèse écrite des quatre éléments retirés (FR / EN)"
                  : "Written Summary of the Four Removed Items (FR / EN)"}
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                {isFr
                  ? "4 modules consolidés · Navigation allégée"
                  : "4 consolidated modules · Streamlined navigation"}
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {REMOVED_ITEMS_SYNTHESIS.map((item) => (
                <article
                  key={item.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between gap-5"
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                          {item.indexLabel}. {isFr ? item.replacementFr : item.replacementEn}
                        </div>
                        <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                          {isFr ? item.titleFr : item.titleEn}
                        </h3>
                        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          {isFr ? item.titleEn : item.titleFr}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => handlePlay(item.id as SynthesisScope)}
                        title={isFr ? "Lire ce point à voix haute" : "Read this item aloud"}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-950 border border-blue-200 dark:border-blue-900 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <FileAudio className="w-3.5 h-3.5" />
                        <span>{isFr ? "Écouter" : "Listen"}</span>
                      </button>
                    </div>

                    <div className="space-y-3 text-sm leading-relaxed">
                      <p className="text-slate-800 dark:text-slate-200">
                        <span className="font-mono text-xs text-slate-500 dark:text-slate-400 mr-2">
                          FR
                        </span>
                        {item.summaryFr}
                      </p>
                      <p className="text-slate-600 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <span className="font-mono text-xs text-slate-500 dark:text-slate-400 mr-2">
                          EN
                        </span>
                        {item.summaryEn}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate(
                          item.targetSection,
                          item.id === "id-photo" ? "image" : item.id === "media-studio" ? "wav" : undefined
                        )
                      }
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      <span>{isFr ? item.actionLabelFr : item.actionLabelEn}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>

                    {item.id === "otp-download" && (
                      <button
                        type="button"
                        onClick={handleProbeOtpRoute}
                        disabled={isProbingOtp}
                        className="text-xs font-mono text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 underline cursor-pointer"
                      >
                        {isProbingOtp
                          ? "..."
                          : isFr
                            ? "Tester route 404"
                            : "Verify 404 route"}
                      </button>
                    )}
                  </div>

                  {item.id === "otp-download" && otpProbeResult && (
                    <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 text-xs font-mono text-slate-700 dark:text-slate-300">
                      GET /api/download/otp → HTTP {otpProbeResult.status}
                    </div>
                  )}
                </article>
              ))}
            </div>
          </section>

          {/* Dialogue Script Transcript */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {isFr
                    ? "Script complet : Dialogue Homme & Femme (FR / EN)"
                    : "Full Script: Male & Female Dialogue (FR / EN)"}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {ttsLang === "fr"
                    ? "Affichage en français · Les tours sont surlignés pendant la lecture hors ligne."
                    : "Displayed in English · Turns highlight automatically during offline playback."}
                </p>
              </div>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                {FULL_SYNTHESIS_DIALOGUE.length} {isFr ? "répliques" : "turns"}
              </span>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
              {FULL_SYNTHESIS_DIALOGUE.map((line, idx) => {
                const isActiveTurn = activeDialogueIndex === idx;
                return (
                  <div
                    key={idx}
                    className={`py-3.5 px-3 rounded-md transition-colors ${
                      isActiveTurn
                        ? "bg-blue-50/80 dark:bg-blue-950/50"
                        : ""
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-baseline gap-2 sm:gap-6">
                      <span
                        className={`text-xs font-mono font-semibold w-44 shrink-0 ${
                          line.speaker === "male"
                            ? "text-blue-700 dark:text-blue-400"
                            : "text-teal-700 dark:text-teal-400"
                        }`}
                      >
                        {ttsLang === "fr" ? line.speakerLabelFr : line.speakerLabelEn}
                      </span>
                      <div className="space-y-1 text-sm leading-relaxed">
                        <p className="text-slate-800 dark:text-slate-200">
                          {ttsLang === "fr" ? line.textFr : line.textEn}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      ) : (
        /* Verified Safeguards & Diagnostics Sub-tab */
        <div className="space-y-6">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 flex items-center justify-center text-emerald-700 dark:text-emerald-400 shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {isFr
                    ? "Garanties vérifiées / Verified Safeguards"
                    : "Verified Safeguards / Garanties vérifiées"}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isFr
                    ? "Contrôles actifs côté serveur Express et secours client Web Speech"
                    : "Active Express server boundary checks and client Web Speech fallback"}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {VERIFIED_SAFEGUARDS.map((item, idx) => (
                <div
                  key={item.id}
                  className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2"
                >
                  <div className="text-xs font-mono text-emerald-700 dark:text-emerald-400">
                    0{idx + 1}. {isFr ? "Vérifié" : "Verified"}
                  </div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
                    {isFr ? item.fr : item.en}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {isFr ? item.en : item.fr}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Live Server Diagnostic Panel */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {isFr
                ? "État des points de terminaison serveur"
                : "Server Endpoint Diagnostics"}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {isFr ? "Synthèse serveur" : "Server TTS"}
                </div>
                <div className="mt-1 font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {serverStatus
                    ? serverStatus.serverTtsAvailable
                      ? isFr
                        ? "Disponible (clé serveur)"
                        : "Available (server key)"
                      : isFr
                        ? "Clé absente → secours local"
                        : "No key → browser fallback"
                    : isFr
                      ? "Hors ligne"
                      : "Offline"}
                </div>
              </div>

              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {isFr ? "Limitation IP" : "IP Rate Limit"}
                </div>
                <div className="mt-1 font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {serverStatus
                    ? `${serverStatus.rateLimitMax} req / ${serverStatus.rateLimitWindowSeconds}s`
                    : "15 req / 60s"}
                </div>
              </div>

              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {isFr ? "Taille max texte" : "Max Text Length"}
                </div>
                <div className="mt-1 font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {serverStatus ? `${serverStatus.maxTextLength} chars` : "3500 chars"}
                </div>
              </div>

              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {isFr ? "Ancienne route OTP" : "Legacy OTP Route"}
                </div>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
                    HTTP 404
                  </span>
                  <button
                    type="button"
                    onClick={handleProbeOtpRoute}
                    disabled={isProbingOtp}
                    className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    {isFr ? "Tester" : "Probe"}
                  </button>
                </div>
              </div>
            </div>

            {otpProbeResult && (
              <pre className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-700 dark:text-slate-300 overflow-x-auto">
                {`GET /api/download/otp -> HTTP ${otpProbeResult.status}\n${otpProbeResult.body}`}
              </pre>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
