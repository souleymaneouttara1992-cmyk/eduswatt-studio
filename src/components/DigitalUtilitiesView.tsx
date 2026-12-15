import React, { useEffect, useRef, useState } from "react";
import {
  AudioLines,
  Crop,
  Download,
  Image as ImageIcon,
  Scissors,
  SlidersHorizontal,
  Upload,
} from "lucide-react";
import { SAMPLE_LAB_IMAGE_PATH } from "../data/synthesisContent";
import type { UiLanguage } from "../types";
import {
  createSampleSpeechCadenceWav,
  processWavSilences,
  type WavAnalysisResult,
} from "../utils/wavProcessor";

interface DigitalUtilitiesViewProps {
  uiLang: UiLanguage;
  initialTab?: "wav" | "image";
}

export const DigitalUtilitiesView: React.FC<DigitalUtilitiesViewProps> = ({
  uiLang,
  initialTab = "wav",
}) => {
  const isFr = uiLang === "fr";
  const [activeTab, setActiveTab] = useState<"wav" | "image">(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // --- WAV SILENCE REMOVAL STATE ---
  const [wavFileName, setWavFileName] = useState<string>("");
  const [audioBuffer, setAudioBuffer] = useState<AudioBuffer | null>(null);
  const [originalWavUrl, setOriginalWavUrl] = useState<string | null>(null);
  const [cleanedWavUrl, setCleanedWavUrl] = useState<string | null>(null);
  const [wavResult, setWavResult] = useState<WavAnalysisResult | null>(null);
  const [thresholdDb, setThresholdDb] = useState<number>(-38);
  const [minSilenceMs, setMinSilenceMs] = useState<number>(450);
  const [paddingMs, setPaddingMs] = useState<number>(80);
  const [wavError, setWavError] = useState<string>("");
  const waveformCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // --- IMAGE CROP / RESIZE / COMPRESSION STATE ---
  const [sourceImage, setSourceImage] = useState<HTMLImageElement | null>(null);
  const [imageFileName, setImageFileName] = useState<string>("acoustic_lab_sample.jpg");
  const [originalBytes, setOriginalBytes] = useState<number>(0);
  const [cropRect, setCropRect] = useState<{ x: number; y: number; w: number; h: number }>({
    x: 0.08,
    y: 0.08,
    w: 0.84,
    h: 0.84,
  }); // Normalized 0..1
  const [aspectPreset, setAspectPreset] = useState<"free" | "16:9" | "4:3" | "1:1">("free");
  const [targetWidth, setTargetWidth] = useState<number>(960);
  const [targetHeight, setTargetHeight] = useState<number>(720);
  const [lockAspect, setLockAspect] = useState<boolean>(true);
  const [outputFormat, setOutputFormat] = useState<"image/jpeg" | "image/webp" | "image/png">(
    "image/jpeg"
  );
  const [quality, setQuality] = useState<number>(82);
  const [processedImageUrl, setProcessedImageUrl] = useState<string | null>(null);
  const [processedBytes, setProcessedBytes] = useState<number>(0);
  const [imageError, setImageError] = useState<string>("");

  const cropCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    return () => {
      if (originalWavUrl) URL.revokeObjectURL(originalWavUrl);
      if (cleanedWavUrl) URL.revokeObjectURL(cleanedWavUrl);
      if (processedImageUrl) URL.revokeObjectURL(processedImageUrl);
    };
  }, [originalWavUrl, cleanedWavUrl, processedImageUrl]);

  // Decode & analyze WAV Blob
  const loadWavBlob = async (blob: Blob, name: string) => {
    setWavError("");
    try {
      const arrayBuf = await blob.arrayBuffer();
      const ctx = new AudioContext();
      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
      await ctx.close();

      if (originalWavUrl) URL.revokeObjectURL(originalWavUrl);
      setOriginalWavUrl(URL.createObjectURL(blob));
      setAudioBuffer(decoded);
      setWavFileName(name);

      const res = processWavSilences(decoded, {
        thresholdDb,
        minSilenceMs,
        paddingMs,
      });
      if (cleanedWavUrl) URL.revokeObjectURL(cleanedWavUrl);
      setCleanedWavUrl(URL.createObjectURL(res.cleanedBlob));
      setWavResult(res);
    } catch {
      setWavError(
        isFr
          ? "Impossible de décoder ce fichier audio. Utilisez un fichier WAV PCM valide."
          : "Unable to decode this audio file. Please provide a valid PCM WAV file."
      );
    }
  };

  // Re-run silence analysis whenever sliders change
  useEffect(() => {
    if (!audioBuffer) return;
    const res = processWavSilences(audioBuffer, {
      thresholdDb,
      minSilenceMs,
      paddingMs,
    });
    if (cleanedWavUrl) URL.revokeObjectURL(cleanedWavUrl);
    setCleanedWavUrl(URL.createObjectURL(res.cleanedBlob));
    setWavResult(res);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioBuffer, thresholdDb, minSilenceMs, paddingMs]);

  // Draw waveform + detected silence spans on canvas
  useEffect(() => {
    const canvas = waveformCanvasRef.current;
    if (!canvas || !wavResult) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Background
    ctx.fillStyle = "#0F172A";
    ctx.fillRect(0, 0, w, h);

    // Highlight removed silence regions
    ctx.fillStyle = "rgba(245, 158, 11, 0.24)";
    for (const seg of wavResult.silenceSegments) {
      const x1 = (seg.startSec / wavResult.originalDurationSec) * w;
      const x2 = (seg.endSec / wavResult.originalDurationSec) * w;
      ctx.fillRect(x1, 0, Math.max(2, x2 - x1), h);
    }

    // Center hairline
    ctx.strokeStyle = "rgba(148, 163, 184, 0.25)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    // Waveform peaks
    const barWidth = w / wavResult.peaks.length;
    ctx.fillStyle = "#2DD4BF";
    wavResult.peaks.forEach((amp, i) => {
      const barHeight = Math.max(2, amp * (h * 0.84));
      const x = i * barWidth;
      const y = (h - barHeight) / 2;
      ctx.fillRect(x, y, Math.max(1.5, barWidth - 1), barHeight);
    });
  }, [wavResult]);

  const handleLoadSampleWav = () => {
    const sampleBlob = createSampleSpeechCadenceWav();
    loadWavBlob(sampleBlob, "sample_acoustic_cadence_with_pauses.wav");
  };

  const handleWavFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    loadWavBlob(file, file.name);
  };

  const handleDownloadCleanedWav = () => {
    if (!wavResult) return;
    const url = URL.createObjectURL(wavResult.cleanedBlob);
    const a = document.createElement("a");
    a.href = url;
    const baseName = wavFileName.replace(/\.[^.]+$/, "") || "audio";
    a.download = `${baseName}-cleaned.wav`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  // --- IMAGE TOOLKIT HANDLERS ---
  const loadImageFromUrl = async (url: string, name: string, knownBytes?: number) => {
    setImageError("");
    try {
      let bytes = knownBytes ?? 0;
      if (!knownBytes) {
        const resp = await fetch(url);
        const blob = await resp.blob();
        bytes = blob.size;
      }
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        setSourceImage(img);
        setImageFileName(name);
        setOriginalBytes(bytes);
        setCropRect({ x: 0.06, y: 0.06, w: 0.88, h: 0.88 });
        setAspectPreset("free");
        setTargetWidth(Math.min(1200, Math.round(img.naturalWidth * 0.88)));
        setTargetHeight(Math.min(900, Math.round(img.naturalHeight * 0.88)));
      };
      img.onerror = () => {
        setImageError(
          isFr ? "Erreur de chargement de l'image." : "Unable to load selected image."
        );
      };
      img.src = url;
    } catch {
      setImageError(
        isFr ? "Erreur de lecture du fichier image." : "Error reading image file."
      );
    }
  };

  useEffect(() => {
    if (activeTab === "image" && !sourceImage) {
      loadImageFromUrl(SAMPLE_LAB_IMAGE_PATH, "acoustic_lab_sample.jpg");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  const applyAspectPreset = (preset: "free" | "16:9" | "4:3" | "1:1") => {
    setAspectPreset(preset);
    if (!sourceImage || preset === "free") return;

    const ratio = preset === "16:9" ? 16 / 9 : preset === "4:3" ? 4 / 3 : 1;
    const natRatio = sourceImage.naturalWidth / sourceImage.naturalHeight;

    let w = 0.8;
    let h = (w * natRatio) / ratio;
    if (h > 0.88) {
      h = 0.88;
      w = (h * ratio) / natRatio;
    }
    const x = (1 - w) / 2;
    const y = (1 - h) / 2;
    setCropRect({ x, y, w, h });

    const pxW = Math.max(32, Math.round(w * sourceImage.naturalWidth));
    const pxH = Math.max(32, Math.round(pxW / ratio));
    setTargetWidth(pxW);
    setTargetHeight(pxH);
  };

  // Draw source image + interactive crop box + generate compressed output
  useEffect(() => {
    if (!sourceImage) return;

    const canvas = cropCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      if (ctx) {
        const cw = canvas.width;
        const ch = canvas.height;
        ctx.clearRect(0, 0, cw, ch);
        ctx.fillStyle = "#0F172A";
        ctx.fillRect(0, 0, cw, ch);

        const scale = Math.min(cw / sourceImage.naturalWidth, ch / sourceImage.naturalHeight);
        const drawW = sourceImage.naturalWidth * scale;
        const drawH = sourceImage.naturalHeight * scale;
        const offsetX = (cw - drawW) / 2;
        const offsetY = (ch - drawH) / 2;

        ctx.drawImage(sourceImage, offsetX, offsetY, drawW, drawH);

        // Dim outer area
        const rx = offsetX + cropRect.x * drawW;
        const ry = offsetY + cropRect.y * drawH;
        const rw = cropRect.w * drawW;
        const rh = cropRect.h * drawH;

        ctx.fillStyle = "rgba(15, 23, 42, 0.58)";
        ctx.fillRect(offsetX, offsetY, drawW, ry - offsetY);
        ctx.fillRect(offsetX, ry + rh, drawW, offsetY + drawH - (ry + rh));
        ctx.fillRect(offsetX, ry, rx - offsetX, rh);
        ctx.fillRect(rx + rw, ry, offsetX + drawW - (rx + rw), rh);

        // Crisp crop frame
        ctx.strokeStyle = "#38BDF8";
        ctx.lineWidth = 2;
        ctx.strokeRect(rx, ry, rw, rh);
      }
    }

    // Encode processed output in an offscreen canvas
    const outCanvas = document.createElement("canvas");
    const safeW = Math.max(16, Math.min(4096, targetWidth));
    const safeH = Math.max(16, Math.min(4096, targetHeight));
    outCanvas.width = safeW;
    outCanvas.height = safeH;
    const outCtx = outCanvas.getContext("2d");
    if (!outCtx) return;

    const sx = Math.round(cropRect.x * sourceImage.naturalWidth);
    const sy = Math.round(cropRect.y * sourceImage.naturalHeight);
    const sw = Math.max(1, Math.round(cropRect.w * sourceImage.naturalWidth));
    const sh = Math.max(1, Math.round(cropRect.h * sourceImage.naturalHeight));

    outCtx.drawImage(sourceImage, sx, sy, sw, sh, 0, 0, safeW, safeH);
    outCanvas.toBlob(
      (blob) => {
        if (!blob) return;
        setProcessedBytes(blob.size);
        setProcessedImageUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return URL.createObjectURL(blob);
        });
      },
      outputFormat,
      outputFormat === "image/png" ? undefined : quality / 100
    );
  }, [sourceImage, cropRect, targetWidth, targetHeight, outputFormat, quality]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const readerUrl = URL.createObjectURL(file);
    loadImageFromUrl(readerUrl, file.name, file.size);
  };

  const handleWidthChange = (nextW: number) => {
    const clamped = Math.max(16, Math.min(4096, nextW || 16));
    setTargetWidth(clamped);
    if (lockAspect && sourceImage) {
      const cropPixelRatio =
        (cropRect.w * sourceImage.naturalWidth) /
        Math.max(1, cropRect.h * sourceImage.naturalHeight);
      setTargetHeight(Math.max(16, Math.round(clamped / cropPixelRatio)));
    }
  };

  const handleHeightChange = (nextH: number) => {
    const clamped = Math.max(16, Math.min(4096, nextH || 16));
    setTargetHeight(clamped);
    if (lockAspect && sourceImage) {
      const cropPixelRatio =
        (cropRect.w * sourceImage.naturalWidth) /
        Math.max(1, cropRect.h * sourceImage.naturalHeight);
      setTargetWidth(Math.max(16, Math.round(clamped * cropPixelRatio)));
    }
  };

  const handleDownloadProcessedImage = () => {
    if (!processedImageUrl) return;
    const ext =
      outputFormat === "image/png" ? "png" : outputFormat === "image/webp" ? "webp" : "jpg";
    const baseName = imageFileName.replace(/\.[^.]+$/, "") || "image";
    const a = document.createElement("a");
    a.href = processedImageUrl;
    a.download = `${baseName}-${targetWidth}x${targetHeight}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div className="space-y-6">
      {/* Header & Utility Tabs */}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between border-b border-slate-200 dark:border-slate-800 pb-5">
        <div className="space-y-1">
          <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
            {isFr
              ? "Outils numériques locaux · Traitement 100% navigateur"
              : "Local Digital Utilities · 100% Browser Processing"}
          </div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {isFr
              ? "Nettoyage des silences WAV & Traitement générique d'images"
              : "Local WAV Silence Removal & Generic Image Processing"}
          </h1>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg self-start shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab("wav")}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === "wav"
                ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
            }`}
          >
            <AudioLines className="w-3.5 h-3.5" />
            <span>{isFr ? "Silences Audio WAV" : "WAV Silence Removal"}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("image")}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === "image"
                ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
            }`}
          >
            <Crop className="w-3.5 h-3.5" />
            <span>{isFr ? "Recadrage & Compression Image" : "Image Crop & Compression"}</span>
          </button>
        </div>
      </div>

      {activeTab === "wav" ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Parameter Column */}
          <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
            <div className="space-y-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-blue-600" />
                <span>{isFr ? "Source & Paramètres RMS" : "Audio Source & RMS Parameters"}</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {isFr
                  ? "Le moteur vidéo externe a été retiré ; cet utilitaire nettoie localement les plages de silence dans vos fichiers WAV."
                  : "External video transcoding has been removed; this utility locally prunes silent gaps from WAV recordings."}
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <label className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white cursor-pointer transition-colors">
                <Upload className="w-3.5 h-3.5" />
                <span>{isFr ? "Importer un fichier .wav" : "Upload .wav Audio"}</span>
                <input
                  type="file"
                  accept="audio/wav,audio/*"
                  onChange={handleWavFileUpload}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={handleLoadSampleWav}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Scissors className="w-3.5 h-3.5" />
                <span>
                  {isFr
                    ? "Générer un WAV de test (avec silences)"
                    : "Generate Sample WAV (with Pauses)"}
                </span>
              </button>
            </div>

            {wavError && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{wavError}</p>
            )}

            <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-600 dark:text-slate-400">
                    {isFr ? "Seuil de détection" : "Silence Threshold"}
                  </span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {thresholdDb} dBFS
                  </span>
                </div>
                <input
                  type="range"
                  min={-55}
                  max={-18}
                  step={1}
                  value={thresholdDb}
                  onChange={(e) => setThresholdDb(Number(e.target.value))}
                  className="w-full accent-blue-700"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-600 dark:text-slate-400">
                    {isFr ? "Durée minimale du silence" : "Minimum Silence Duration"}
                  </span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {minSilenceMs} ms
                  </span>
                </div>
                <input
                  type="range"
                  min={150}
                  max={1500}
                  step={50}
                  value={minSilenceMs}
                  onChange={(e) => setMinSilenceMs(Number(e.target.value))}
                  className="w-full accent-blue-700"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-600 dark:text-slate-400">
                    {isFr ? "Marge acoustique conservée" : "Edge Padding Preserved"}
                  </span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {paddingMs} ms
                  </span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={250}
                  step={10}
                  value={paddingMs}
                  onChange={(e) => setPaddingMs(Number(e.target.value))}
                  className="w-full accent-blue-700"
                />
              </div>
            </div>
          </div>

          {/* Right Waveform & Before/After Stage */}
          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            {!wavResult ? (
              <div className="py-16 text-center space-y-3">
                <AudioLines className="w-10 h-10 text-slate-400 mx-auto" />
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {isFr
                    ? "Aucun fichier audio chargé"
                    : "No WAV Recording Loaded Yet"}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  {isFr
                    ? "Importez un fichier .wav local ou générez un signal de démonstration pour inspecter l'onde sonore et supprimer les silences."
                    : "Upload a local .wav file or generate a test cadence recording to inspect the waveform and trim silent segments."}
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      {wavFileName}
                    </div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {isFr
                        ? "Analyse spectrale & zones de silence détectées"
                        : "Waveform Analysis & Highlighted Silence Intervals"}
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={handleDownloadCleanedWav}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-teal-700 hover:bg-teal-800 text-white whitespace-nowrap self-start cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isFr ? "Télécharger WAV nettoyé" : "Download Cleaned WAV"}</span>
                  </button>
                </div>

                <canvas
                  ref={waveformCanvasRef}
                  width={760}
                  height={160}
                  className="w-full h-40 rounded-lg border border-slate-200 dark:border-slate-800"
                />

                <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    {isFr
                      ? "Barres turquoise : signal vocal conservé"
                      : "Teal bars: active audio retained"}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-600 dark:text-amber-400">
                    {isFr
                      ? "Zones ambre : silences supprimés"
                      : "Amber bands: pruned silence segments"}
                  </span>
                </div>

                {/* Metrics Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2">
                  <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {isFr ? "Durée initiale" : "Original Length"}
                    </div>
                    <div className="mt-1 text-lg font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {wavResult.originalDurationSec.toFixed(2)} s
                    </div>
                  </div>

                  <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {isFr ? "Durée nettoyée" : "Cleaned Length"}
                    </div>
                    <div className="mt-1 text-lg font-mono font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
                      {wavResult.cleanedDurationSec.toFixed(2)} s
                    </div>
                  </div>

                  <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {isFr ? "Silences coupés" : "Gaps Removed"}
                    </div>
                    <div className="mt-1 text-lg font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {wavResult.removedCount}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {isFr ? "Gain de temps" : "Duration Reduced"}
                    </div>
                    <div className="mt-1 text-lg font-mono font-semibold text-blue-700 dark:text-blue-400 tabular-nums">
                      -{wavResult.savedPercent.toFixed(1)}%
                    </div>
                  </div>
                </div>

                {/* Before / After Audio Players */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                  <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      {isFr ? "Audio original" : "Original Audio"}
                    </div>
                    {originalWavUrl && <audio controls src={originalWavUrl} className="w-full h-9" />}
                  </div>

                  <div className="p-3.5 rounded-lg border border-teal-200 dark:border-teal-900 space-y-2">
                    <div className="text-xs font-medium text-teal-700 dark:text-teal-400">
                      {isFr ? "Audio nettoyé (16-bit PCM)" : "Cleaned Audio (16-bit PCM)"}
                    </div>
                    {cleanedWavUrl && <audio controls src={cleanedWavUrl} className="w-full h-9" />}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        /* Image Crop, Resize & Compression Tab */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Controls */}
          <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
            <div className="space-y-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-blue-600" />
                <span>{isFr ? "Outils d'image génériques" : "Generic Image Tools"}</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {isFr
                  ? "Recadrage libre ou proportionnel, redimensionnement exact et compression JPEG/WebP/PNG sans planches d'identité ni détourage."
                  : "Free or proportional cropping, exact resizing, and JPEG/WebP/PNG compression without ID photo sheets or background replacement."}
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <label className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white cursor-pointer transition-colors">
                <Upload className="w-3.5 h-3.5" />
                <span>{isFr ? "Importer une image" : "Upload Image"}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageUpload}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={() => loadImageFromUrl(SAMPLE_LAB_IMAGE_PATH, "acoustic_lab_sample.jpg")}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-100 cursor-pointer"
              >
                {isFr ? "Recharger photo laboratoire" : "Reload Lab Sample Photo"}
              </button>
            </div>

            {imageError && <p className="text-xs text-rose-600">{imageError}</p>}

            {/* Crop Aspect Presets */}
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                {isFr ? "Ratio de recadrage" : "Crop Aspect Ratio"}
              </span>
              <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg">
                {(["free", "16:9", "4:3", "1:1"] as const).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => applyAspectPreset(preset)}
                    className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                      aspectPreset === preset
                        ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs"
                        : "text-slate-600 dark:text-slate-400"
                    }`}
                  >
                    {preset === "free" ? (isFr ? "Libre" : "Free") : preset}
                  </button>
                ))}
              </div>
            </div>

            {/* Crop Bounds */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-500">X ({Math.round(cropRect.x * 100)}%)</span>
                <input
                  type="range"
                  min={0}
                  max={0.85}
                  step={0.01}
                  value={cropRect.x}
                  onChange={(e) => {
                    const nx = Number(e.target.value);
                    setCropRect((r) => ({ ...r, x: nx, w: Math.min(r.w, 1 - nx) }));
                  }}
                  className="w-full accent-blue-700"
                />
              </label>

              <label className="space-y-1">
                <span className="text-slate-500">Y ({Math.round(cropRect.y * 100)}%)</span>
                <input
                  type="range"
                  min={0}
                  max={0.85}
                  step={0.01}
                  value={cropRect.y}
                  onChange={(e) => {
                    const ny = Number(e.target.value);
                    setCropRect((r) => ({ ...r, y: ny, h: Math.min(r.h, 1 - ny) }));
                  }}
                  className="w-full accent-blue-700"
                />
              </label>

              <label className="space-y-1">
                <span className="text-slate-500">
                  {isFr ? "Largeur" : "Width"} ({Math.round(cropRect.w * 100)}%)
                </span>
                <input
                  type="range"
                  min={0.1}
                  max={1 - cropRect.x}
                  step={0.01}
                  value={cropRect.w}
                  onChange={(e) => {
                    setAspectPreset("free");
                    setCropRect((r) => ({ ...r, w: Number(e.target.value) }));
                  }}
                  className="w-full accent-blue-700"
                />
              </label>

              <label className="space-y-1">
                <span className="text-slate-500">
                  {isFr ? "Hauteur" : "Height"} ({Math.round(cropRect.h * 100)}%)
                </span>
                <input
                  type="range"
                  min={0.1}
                  max={1 - cropRect.y}
                  step={0.01}
                  value={cropRect.h}
                  onChange={(e) => {
                    setAspectPreset("free");
                    setCropRect((r) => ({ ...r, h: Number(e.target.value) }));
                  }}
                  className="w-full accent-blue-700"
                />
              </label>
            </div>

            {/* Resize & Compression */}
            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isFr ? "Redimensionnement (px)" : "Target Dimensions (px)"}
                </span>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={lockAspect}
                    onChange={(e) => setLockAspect(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span>{isFr ? "Conserver ratio" : "Lock ratio"}</span>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  min={16}
                  max={4096}
                  value={targetWidth}
                  onChange={(e) => handleWidthChange(Number(e.target.value))}
                  className="px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums"
                />
                <input
                  type="number"
                  min={16}
                  max={4096}
                  value={targetHeight}
                  onChange={(e) => handleHeightChange(Number(e.target.value))}
                  className="px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isFr ? "Format de compression" : "Compression Format"}
                </span>
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg">
                  {(
                    [
                      { mime: "image/jpeg", label: "JPEG" },
                      { mime: "image/webp", label: "WebP" },
                      { mime: "image/png", label: "PNG" },
                    ] as const
                  ).map((fmt) => (
                    <button
                      key={fmt.mime}
                      type="button"
                      onClick={() => setOutputFormat(fmt.mime)}
                      className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                        outputFormat === fmt.mime
                          ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs"
                          : "text-slate-600 dark:text-slate-400"
                      }`}
                    >
                      {fmt.label}
                    </button>
                  ))}
                </div>
              </div>

              {outputFormat !== "image/png" && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-600 dark:text-slate-400">
                      {isFr ? "Qualité" : "Quality"}
                    </span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {quality}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    value={quality}
                    onChange={(e) => setQuality(Number(e.target.value))}
                    className="w-full accent-blue-700"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Right Canvas & Export Stage */}
          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {imageFileName}
                  {sourceImage
                    ? ` · ${sourceImage.naturalWidth}×${sourceImage.naturalHeight} px`
                    : ""}
                </div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {isFr ? "Zone de recadrage & Aperçu compressé" : "Crop Frame & Compressed Output"}
                </h3>
              </div>

              <button
                type="button"
                disabled={!processedImageUrl}
                onClick={handleDownloadProcessedImage}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-50 whitespace-nowrap self-start cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isFr ? "Télécharger l'image" : "Download Image"}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {isFr ? "Cadre de recadrage" : "Crop Selection"}
                </div>
                <canvas
                  ref={cropCanvasRef}
                  width={480}
                  height={360}
                  className="w-full aspect-4/3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950"
                />
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {isFr ? "Résultat exportable" : "Processed Output"}
                </div>
                <div className="w-full aspect-4/3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-center overflow-hidden p-2">
                  {processedImageUrl ? (
                    <img
                      src={processedImageUrl}
                      alt="Processed output preview"
                      referrerPolicy="no-referrer"
                      className="max-w-full max-h-full object-contain rounded"
                    />
                  ) : (
                    <span className="text-xs text-slate-400">...</span>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2">
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {isFr ? "Taille initiale" : "Original Size"}
                </div>
                <div className="mt-1 text-base font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {originalBytes > 0 ? `${(originalBytes / 1024).toFixed(1)} KB` : "—"}
                </div>
              </div>

              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {isFr ? "Taille exportée" : "Output Size"}
                </div>
                <div className="mt-1 text-base font-mono font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
                  {processedBytes > 0 ? `${(processedBytes / 1024).toFixed(1)} KB` : "—"}
                </div>
              </div>

              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {isFr ? "Dimensions finales" : "Final Resolution"}
                </div>
                <div className="mt-1 text-base font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {targetWidth}×{targetHeight}
                </div>
              </div>

              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {isFr ? "Réduction" : "Size Reduction"}
                </div>
                <div className="mt-1 text-base font-mono font-semibold text-blue-700 dark:text-blue-400 tabular-nums">
                  {originalBytes > 0 && processedBytes > 0
                    ? `${(((originalBytes - processedBytes) / originalBytes) * 100).toFixed(1)}%`
                    : "—"}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
