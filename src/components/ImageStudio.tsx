import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FileText,
  FlipHorizontal,
  FlipVertical,
  Image as ImageIcon,
  Layers,
  Loader2,
  RotateCw,
  ScanText,
  Trash2,
} from 'lucide-react';
import { formatBytes, Translations } from '../i18n/translations';
import { studioApi } from '../services/api';
import { UploadedFile } from '../types/studio';
import { FileDropzone } from './FileDropzone';

interface ImageStudioProps {
  t: Translations;
  defaultQuality: number;
  defaultOcrLanguages: string[];
  onOperationCompleted: () => void;
}

interface ImageMeta {
  width: number;
  height: number;
  format: string;
  sizeBytes: number;
  hasAlpha: boolean;
  hasExif: boolean;
}

export function ImageStudio({
  t,
  defaultQuality,
  defaultOcrLanguages,
  onOperationCompleted,
}: ImageStudioProps) {
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [metaMap, setMetaMap] = useState<Record<string, ImageMeta>>({});
  const [activeTab, setActiveTab] = useState<'edit' | 'ocr'>('edit');

  // Image processing parameters
  const [targetFormat, setTargetFormat] = useState<'webp' | 'png' | 'jpg' | 'bmp' | 'tiff' | 'avif'>('webp');
  const [quality, setQuality] = useState(defaultQuality || 85);
  const [resizeMode, setResizeMode] = useState<'none' | 'pixels' | 'percent'>('none');
  const [widthPx, setWidthPx] = useState<string>('');
  const [heightPx, setHeightPx] = useState<string>('');
  const [scalePercent, setScalePercent] = useState(100);
  const [keepAspect, setKeepAspect] = useState(true);
  const [rotateDeg, setRotateDeg] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [brightness, setBrightness] = useState(1.0);
  const [contrast, setContrast] = useState(1.0);
  const [sharpen, setSharpen] = useState(0);
  const [keepMetadata, setKeepMetadata] = useState(true);
  const [cropEnabled, setCropEnabled] = useState(false);
  const [cropLeft, setCropLeft] = useState(0);
  const [cropTop, setCropTop] = useState(0);
  const [cropWidth, setCropWidth] = useState(400);
  const [cropHeight, setCropHeight] = useState(300);

  // OCR parameters
  const [ocrLangs, setOcrLangs] = useState<string[]>(
    defaultOcrLanguages?.length ? defaultOcrLanguages : ['fra', 'eng']
  );
  const [ocrAutoOrient, setOcrAutoOrient] = useState(true);
  const [ocrExportFormat, setOcrExportFormat] = useState<'txt' | 'docx'>('txt');

  // State
  const [busy, setBusy] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [imageResult, setImageResult] = useState<{
    outputFilename: string;
    outputUrl: string;
    info: ImageMeta;
    originalSizeBytes: number;
    durationMs: number;
  } | null>(null);
  const [ocrResult, setOcrResult] = useState<{
    text: string;
    confidence: number;
    wordCount: number;
    lineCount: number;
    outputFilename: string;
    outputUrl: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const selectedFile = files.find((f) => f.fileId === selectedId) || null;
  const selectedMeta = selectedFile ? metaMap[selectedFile.fileId] : undefined;

  useEffect(() => {
    if (!selectedFile || metaMap[selectedFile.fileId]) return;
    void studioApi
      .inspectImage(selectedFile.fileId)
      .then(({ info }) => {
        const m = info as unknown as ImageMeta;
        setMetaMap((prev) => ({ ...prev, [selectedFile.fileId]: m }));
        if (!widthPx && m.width) setWidthPx(String(m.width));
        if (!heightPx && m.height) setHeightPx(String(m.height));
      })
      .catch(() => {
        // Handled cleanly if unreadable
      });
  }, [selectedFile, metaMap, widthPx, heightPx]);

  const handleImported = (imported: UploadedFile[]) => {
    setFiles((prev) => [...prev, ...imported]);
    if (!selectedId && imported[0]) setSelectedId(imported[0].fileId);
    setError(null);
  };

  const buildOptions = () => ({
    targetFormat,
    quality,
    width: resizeMode === 'pixels' && widthPx ? Number(widthPx) : undefined,
    height: resizeMode === 'pixels' && heightPx ? Number(heightPx) : undefined,
    scalePercent: resizeMode === 'percent' ? scalePercent : undefined,
    keepAspectRatio: keepAspect,
    rotate: rotateDeg,
    flipHorizontal: flipH,
    flipVertical: flipV,
    brightness,
    contrast,
    sharpen,
    keepMetadata,
    ...(cropEnabled
      ? { crop: { left: cropLeft, top: cropTop, width: cropWidth, height: cropHeight } }
      : {}),
  });

  const handleProcessSingle = async () => {
    if (!selectedFile) return;
    setBusy(true);
    setError(null);
    setImageResult(null);
    try {
      const res = await studioApi.processImage(selectedFile.fileId, buildOptions());
      setImageResult({
        outputFilename: res.outputFilename,
        outputUrl: res.outputUrl,
        info: res.info as unknown as ImageMeta,
        originalSizeBytes: res.originalSizeBytes,
        durationMs: res.durationMs,
      });
      onOperationCompleted();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleProcessAll = async () => {
    if (files.length === 0) return;
    setBusy(true);
    setError(null);
    setBatchProgress({ done: 0, total: files.length });
    try {
      let lastRes: typeof imageResult = null;
      for (let i = 0; i < files.length; i++) {
        const res = await studioApi.processImage(files[i].fileId, buildOptions());
        lastRes = {
          outputFilename: res.outputFilename,
          outputUrl: res.outputUrl,
          info: res.info as unknown as ImageMeta,
          originalSizeBytes: res.originalSizeBytes,
          durationMs: res.durationMs,
        };
        setBatchProgress({ done: i + 1, total: files.length });
      }
      if (lastRes) setImageResult(lastRes);
      onOperationCompleted();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
      setBatchProgress(null);
    }
  };

  const handleRunOcr = async () => {
    if (!selectedFile) return;
    if (ocrLangs.length === 0) {
      setError('Sélectionnez au moins une langue OCR (Français, Anglais ou Arabe).');
      return;
    }
    setBusy(true);
    setError(null);
    setOcrResult(null);
    try {
      const res = await studioApi.runOcr(selectedFile.fileId, {
        languages: ocrLangs,
        autoOrient: ocrAutoOrient,
        exportFormat: ocrExportFormat,
      });
      setOcrResult(res);
      onOperationCompleted();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const toggleOcrLang = (code: string) => {
    setOcrLangs((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const previewCssFilter = `brightness(${brightness}) contrast(${contrast})`;
  const previewCssTransform = `rotate(${rotateDeg}deg) scaleX(${flipH ? -1 : 1}) scaleY(${flipV ? -1 : 1})`;

  return (
    <div className="space-y-5">
      {/* Header & Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            {t.nav.image}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Conversion, redimensionnement, recadrage, filtres et reconnaissance OCR locale (PNG, JPG, WEBP, BMP, TIFF, AVIF)
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setActiveTab('edit')}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'edit'
                ? 'bg-white text-blue-700 shadow-xs dark:bg-slate-900 dark:text-blue-400'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
            }`}
          >
            <ImageIcon className="h-3.5 w-3.5" />
            <span>Retouche & Conversion</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ocr')}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'ocr'
                ? 'bg-white text-blue-700 shadow-xs dark:bg-slate-900 dark:text-blue-400'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
            }`}
          >
            <ScanText className="h-3.5 w-3.5" />
            <span>OCR Local (Texte depuis image)</span>
          </button>
        </div>
      </div>

      {/* 1. Import Dropzone */}
      <FileDropzone
        accept="image/*,.bmp,.tiff,.tif,.webp,.avif"
        onFilesImported={handleImported}
        t={t}
        helperText="Formats pris en charge : PNG, JPG, JPEG, WEBP, BMP, TIFF, AVIF, GIF · Traitement multiple pris en charge"
      />

      {/* 2. File List + 3. Parameters + 4. Preview */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left: Imported Files & Parameters */}
        <div className="space-y-4 xl:col-span-5">
          {/* File List */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {t.common.importedFiles} ({files.length})
              </h2>
              {files.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setFiles([]);
                    setSelectedId(null);
                    setImageResult(null);
                    setOcrResult(null);
                  }}
                  className="text-xs font-medium text-slate-500 hover:text-red-600 dark:text-slate-400"
                >
                  {t.common.clearList}
                </button>
              )}
            </div>

            {files.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                {t.common.noFileSelected}
              </p>
            ) : (
              <div className="max-h-48 space-y-1.5 overflow-y-auto">
                {files.map((file) => {
                  const meta = metaMap[file.fileId];
                  const active = file.fileId === selectedId;
                  return (
                    <div
                      key={file.fileId}
                      onClick={() => setSelectedId(file.fileId)}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${
                        active
                          ? 'border-[#0E7AFE] bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/30'
                          : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                          {file.originalName}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatBytes(file.sizeBytes)}
                          {meta ? ` · ${meta.width}×${meta.height} px · ${meta.format.toUpperCase()}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setFiles((prev) => prev.filter((f) => f.fileId !== file.fileId));
                          if (selectedId === file.fileId) setSelectedId(null);
                        }}
                        className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-red-600 dark:hover:bg-slate-700"
                        aria-label="Retirer ce fichier"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Parameters Panel */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="mb-3 font-display text-sm font-bold text-slate-900 dark:text-white">
              {t.common.parameters}
            </h2>

            {activeTab === 'edit' ? (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      Format de sortie
                    </label>
                    <select
                      value={targetFormat}
                      onChange={(e) => setTargetFormat(e.target.value as typeof targetFormat)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      <option value="webp">WEBP (Compression moderne)</option>
                      <option value="png">PNG (Sans perte + transparence)</option>
                      <option value="jpg">JPG / JPEG</option>
                      <option value="tiff">TIFF</option>
                      <option value="bmp">BMP</option>
                      <option value="avif">AVIF</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                      Qualité ({quality} %)
                    </label>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      value={quality}
                      onChange={(e) => setQuality(Number(e.target.value))}
                      className="mt-2 w-full accent-[#0E7AFE]"
                    />
                  </div>
                </div>

                {/* Resize */}
                <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-700 dark:text-slate-300">Redimensionnement</span>
                    <div className="flex gap-1">
                      {(['none', 'pixels', 'percent'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setResizeMode(m)}
                          className={`rounded px-2 py-1 text-[11px] font-semibold ${
                            resizeMode === m
                              ? 'bg-[#0E7AFE] text-white'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {m === 'none' ? 'Original' : m === 'pixels' ? 'Pixels' : '%'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {resizeMode === 'pixels' && (
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        placeholder="Largeur (px)"
                        value={widthPx}
                        onChange={(e) => setWidthPx(e.target.value)}
                        className="rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-800"
                      />
                      <input
                        type="number"
                        placeholder="Hauteur (px)"
                        value={heightPx}
                        onChange={(e) => setHeightPx(e.target.value)}
                        className="rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-800"
                      />
                      <label className="col-span-2 flex items-center gap-2 text-slate-600 dark:text-slate-400">
                        <input
                          type="checkbox"
                          checked={keepAspect}
                          onChange={(e) => setKeepAspect(e.target.checked)}
                          className="accent-[#0E7AFE]"
                        />
                        <span>Conserver les proportions</span>
                      </label>
                    </div>
                  )}

                  {resizeMode === 'percent' && (
                    <div>
                      <input
                        type="range"
                        min={10}
                        max={200}
                        step={5}
                        value={scalePercent}
                        onChange={(e) => setScalePercent(Number(e.target.value))}
                        className="w-full accent-[#0E7AFE]"
                      />
                      <p className="font-mono text-[11px] text-slate-500">Échelle : {scalePercent} %</p>
                    </div>
                  )}
                </div>

                {/* Orientation & Crop */}
                <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setRotateDeg((d) => (d + 90) % 360)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1.5 font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                      <span>Pivoter ({rotateDeg}°)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFlipH((v) => !v)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium ${
                        flipH
                          ? 'border-[#0E7AFE] bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                          : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      <FlipHorizontal className="h-3.5 w-3.5" />
                      <span>Miroir H</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFlipV((v) => !v)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium ${
                        flipV
                          ? 'border-[#0E7AFE] bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                          : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      <FlipVertical className="h-3.5 w-3.5" />
                      <span>Miroir V</span>
                    </button>
                  </div>

                  <label className="flex items-center gap-2 pt-1 text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={cropEnabled}
                      onChange={(e) => setCropEnabled(e.target.checked)}
                      className="accent-[#0E7AFE]"
                    />
                    <span>Activer le recadrage manuel (px)</span>
                  </label>

                  {cropEnabled && (
                    <div className="grid grid-cols-4 gap-2">
                      <input
                        type="number"
                        value={cropLeft}
                        onChange={(e) => setCropLeft(Number(e.target.value))}
                        placeholder="X"
                        title="Position X"
                        className="rounded border border-slate-300 px-2 py-1 font-mono dark:border-slate-700 dark:bg-slate-800"
                      />
                      <input
                        type="number"
                        value={cropTop}
                        onChange={(e) => setCropTop(Number(e.target.value))}
                        placeholder="Y"
                        title="Position Y"
                        className="rounded border border-slate-300 px-2 py-1 font-mono dark:border-slate-700 dark:bg-slate-800"
                      />
                      <input
                        type="number"
                        value={cropWidth}
                        onChange={(e) => setCropWidth(Number(e.target.value))}
                        placeholder="Larg."
                        title="Largeur"
                        className="rounded border border-slate-300 px-2 py-1 font-mono dark:border-slate-700 dark:bg-slate-800"
                      />
                      <input
                        type="number"
                        value={cropHeight}
                        onChange={(e) => setCropHeight(Number(e.target.value))}
                        placeholder="Haut."
                        title="Hauteur"
                        className="rounded border border-slate-300 px-2 py-1 font-mono dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>
                  )}
                </div>

                {/* Light, Contrast, Sharpness */}
                <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div>
                    <div className="flex justify-between">
                      <span>Luminosité</span>
                      <span className="font-mono">{Math.round(brightness * 100)} %</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={1.8}
                      step={0.05}
                      value={brightness}
                      onChange={(e) => setBrightness(Number(e.target.value))}
                      className="w-full accent-[#0E7AFE]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between">
                      <span>Contraste</span>
                      <span className="font-mono">{Math.round(contrast * 100)} %</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={1.8}
                      step={0.05}
                      value={contrast}
                      onChange={(e) => setContrast(Number(e.target.value))}
                      className="w-full accent-[#0E7AFE]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between">
                      <span>Netteté</span>
                      <span className="font-mono">{sharpen.toFixed(1)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={3}
                      step={0.3}
                      value={sharpen}
                      onChange={(e) => setSharpen(Number(e.target.value))}
                      className="w-full accent-[#0E7AFE]"
                    />
                  </div>

                  <label className="flex items-center gap-2 pt-1 text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={keepMetadata}
                      onChange={(e) => setKeepMetadata(e.target.checked)}
                      className="accent-[#0E7AFE]"
                    />
                    <span>Conserver les métadonnées EXIF</span>
                  </label>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    type="button"
                    disabled={!selectedFile || busy}
                    onClick={() => void handleProcessSingle()}
                    className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#0E7AFE] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
                  >
                    {busy && !batchProgress ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <ImageIcon className="h-4 w-4" />
                    )}
                    <span>Traiter l’image sélectionnée</span>
                  </button>

                  {files.length > 1 && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleProcessAll()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-blue-600 px-3.5 py-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50 dark:border-blue-500 dark:text-blue-400 dark:hover:bg-blue-950/30"
                    >
                      <Layers className="h-4 w-4" />
                      <span>Tout traiter ({files.length})</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              /* OCR Parameters */
              <div className="space-y-4 text-xs">
                <p className="text-slate-600 dark:text-slate-400">
                  Extraction de texte hors connexion via Tesseract OCR local (documents numérisés, notes, captures).
                </p>
                <div>
                  <span className="mb-2 block font-medium text-slate-700 dark:text-slate-300">
                    Langues de reconnaissance locales
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { code: 'fra', label: 'Français' },
                      { code: 'eng', label: 'Anglais' },
                      { code: 'ara', label: 'Arabe' },
                    ].map((lang) => (
                      <label
                        key={lang.code}
                        className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700"
                      >
                        <input
                          type="checkbox"
                          checked={ocrLangs.includes(lang.code)}
                          onChange={() => toggleOcrLang(lang.code)}
                          className="accent-[#0E7AFE]"
                        />
                        <span>{lang.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={ocrAutoOrient}
                    onChange={(e) => setOcrAutoOrient(e.target.checked)}
                    className="accent-[#0E7AFE]"
                  />
                  <span>Corriger automatiquement l’orientation et améliorer la netteté</span>
                </label>

                <div>
                  <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                    Format d’exportation
                  </label>
                  <select
                    value={ocrExportFormat}
                    onChange={(e) => setOcrExportFormat(e.target.value as 'txt' | 'docx')}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="txt">Fichier texte (.txt)</option>
                    <option value="docx">Document Word (.docx)</option>
                  </select>
                </div>

                <button
                  type="button"
                  disabled={!selectedFile || busy}
                  onClick={() => void handleRunOcr()}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0E7AFE] px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanText className="h-4 w-4" />}
                  <span>Extraire le texte localement (OCR)</span>
                </button>
              </div>
            )}

            {batchProgress && (
              <div className="mt-3 space-y-1 text-xs">
                <div className="flex justify-between font-mono">
                  <span>Traitement multiple...</span>
                  <span>
                    {batchProgress.done}/{batchProgress.total}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full bg-[#0E7AFE]"
                    style={{ width: `${Math.round((batchProgress.done / batchProgress.total) * 100)}%` }}
                  />
                </div>
              </div>
            )}

            {error && (
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
          </div>
        </div>

        {/* Right: Before/After Preview & Results */}
        <div className="space-y-4 xl:col-span-7">
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="mb-3 font-display text-sm font-bold text-slate-900 dark:text-white">
              {t.common.preview} ({t.common.before} / {t.common.after})
            </h2>

            {!selectedFile ? (
              <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/40">
                {t.common.noFileSelected}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <p className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400">
                    {t.common.before} · {formatBytes(selectedFile.sizeBytes)}
                    {selectedMeta ? ` (${selectedMeta.width}×${selectedMeta.height})` : ''}
                  </p>
                  <div className="flex h-64 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100 p-2 dark:border-slate-800 dark:bg-slate-950">
                    <img
                      src={selectedFile.url}
                      alt={selectedFile.originalName}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400">
                    {imageResult
                      ? `${t.common.after} (réel) · ${formatBytes(imageResult.info.sizeBytes)} (${imageResult.info.width}×${imageResult.info.height})`
                      : `${t.common.after} (aperçu en direct)`}
                  </p>
                  <div className="flex h-64 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100 p-2 dark:border-slate-800 dark:bg-slate-950">
                    {imageResult ? (
                      <img
                        src={imageResult.outputUrl}
                        alt={imageResult.outputFilename}
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <img
                        src={selectedFile.url}
                        alt="Aperçu des réglages"
                        style={{ filter: previewCssFilter, transform: previewCssTransform }}
                        className="max-h-full max-w-full object-contain transition-transform duration-150"
                      />
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Image Output Result Card */}
          {imageResult && activeTab === 'edit' && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/30">
              <div className="text-xs">
                <p className="font-display font-bold text-emerald-900 dark:text-emerald-200">
                  Image exportée : {imageResult.outputFilename}
                </p>
                <p className="mt-0.5 font-mono text-emerald-800 dark:text-emerald-300 tabular-nums">
                  {formatBytes(imageResult.originalSizeBytes)} → {formatBytes(imageResult.info.sizeBytes)} ·{' '}
                  {imageResult.info.width}×{imageResult.info.height} px · {imageResult.durationMs} ms
                </p>
              </div>
              <a
                href={`${imageResult.outputUrl}?download=1`}
                download={imageResult.outputFilename}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap shrink-0"
              >
                <Download className="h-4 w-4" />
                <span>{t.common.download}</span>
              </a>
            </div>
          )}

          {/* OCR Result Card */}
          {ocrResult && activeTab === 'ocr' && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs">
                  <h3 className="font-display font-bold text-slate-900 dark:text-white">
                    Texte extrait par OCR local
                  </h3>
                  <p className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                    {ocrResult.wordCount} mots · {ocrResult.lineCount} lignes · Confiance {ocrResult.confidence} %
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(ocrResult.text);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1800);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copied ? 'Copié' : 'Copier'}</span>
                  </button>
                  <a
                    href={`${ocrResult.outputUrl}?download=1`}
                    download={ocrResult.outputFilename}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E7AFE] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>Télécharger ({ocrExportFormat.toUpperCase()})</span>
                  </a>
                </div>
              </div>

              <textarea
                value={ocrResult.text}
                onChange={(e) => setOcrResult({ ...ocrResult, text: e.target.value })}
                rows={8}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
