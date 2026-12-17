import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Square,
  Trash2,
} from 'lucide-react';
import { formatBytes, Translations } from '../i18n/translations';
import { studioApi } from '../services/api';
import { BatchState, UploadedFile } from '../types/studio';
import { FileDropzone } from './FileDropzone';

interface BatchStudioProps {
  t: Translations;
  batchState: BatchState | null;
  onRefreshBatch: () => void;
  onOperationCompleted: () => void;
}

export function BatchStudio({
  t,
  batchState,
  onRefreshBatch,
  onOperationCompleted,
}: BatchStudioProps) {
  const [stagedFiles, setStagedFiles] = useState<Array<UploadedFile & { selected: boolean }>>([]);
  const [operation, setOperation] = useState<string>('image-convert');
  const [targetFormat, setTargetFormat] = useState<string>('webp');
  const [quality, setQuality] = useState<number>(85);
  const [videoPreset, setVideoPreset] = useState<string>('standard');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const hasRunning = batchState?.jobs.some((j) => j.status === 'running' || j.status === 'pending');
    if (!hasRunning) return;
    const timer = setInterval(() => {
      onRefreshBatch();
      onOperationCompleted();
    }, 800);
    return () => clearInterval(timer);
  }, [batchState, onRefreshBatch, onOperationCompleted]);

  const handleOperationChange = (op: string) => {
    setOperation(op);
    if (op === 'image-convert') setTargetFormat('webp');
    else if (op === 'video-convert') setTargetFormat('mp4');
    else if (op === 'video-extract-audio' || op === 'audio-convert') setTargetFormat('mp3');
    else if (op === 'ocr-extract' || op === 'pdf-to-txt' || op === 'transcribe') setTargetFormat('txt');
    else if (op === 'pdf-to-docx' || op === 'doc-convert') setTargetFormat('docx');
  };

  const handleStartBatch = async () => {
    setError(null);
    const selected = stagedFiles.filter((f) => f.selected);
    if (selected.length === 0) {
      setError('Sélectionnez au moins un fichier dans la liste avant de démarrer le lot.');
      return;
    }

    try {
      await studioApi.enqueueBatch(
        selected.map((f) => ({
          fileId: f.fileId,
          operation,
          params: {
            targetFormat,
            quality,
            preset: videoPreset,
          },
        }))
      );
      setStagedFiles((prev) => prev.filter((f) => !f.selected));
      onRefreshBatch();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const selectedCount = stagedFiles.filter((f) => f.selected).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            {t.nav.batch}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            File d’attente contrôlée ({batchState?.maxConcurrentTasks ?? 2} tâches simultanées max pour préserver la RAM)
          </p>
        </div>

        <div className="flex items-center gap-2">
          {batchState?.paused ? (
            <button
              type="button"
              onClick={() => void studioApi.resumeBatch().then(onRefreshBatch)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Play className="h-3.5 w-3.5" />
              <span>Reprendre la file</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void studioApi.pauseBatch().then(onRefreshBatch)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Pause className="h-3.5 w-3.5" />
              <span>Mettre en pause</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void studioApi.clearBatch().then(onRefreshBatch)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Nettoyer terminés</span>
          </button>
        </div>
      </div>

      <FileDropzone
        accept="*/*"
        onFilesImported={(imported) => {
          setStagedFiles((prev) => [
            ...prev,
            ...imported.map((f) => ({ ...f, selected: true })),
          ]);
          setError(null);
        }}
        t={t}
        helperText="Importez plusieurs images, vidéos, fichiers audio ou documents PDF à traiter en série"
      />

      {/* Staging + Common Params */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 xl:col-span-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Fichiers sélectionnés ({selectedCount}/{stagedFiles.length})
            </h2>
            {stagedFiles.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setStagedFiles((prev) => {
                    const allSelected = prev.every((f) => f.selected);
                    return prev.map((f) => ({ ...f, selected: !allSelected }));
                  })
                }
                className="text-xs font-semibold text-[#0E7AFE] hover:underline"
              >
                Tout (dé)cocher
              </button>
            )}
          </div>

          {stagedFiles.length === 0 ? (
            <p className="py-5 text-center text-xs text-slate-500 dark:text-slate-400">
              Importez des fichiers ci-dessus pour préparer un lot.
            </p>
          ) : (
            <div className="max-h-48 space-y-1.5 overflow-y-auto">
              {stagedFiles.map((file) => (
                <label
                  key={file.fileId}
                  className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <input
                      type="checkbox"
                      checked={file.selected}
                      onChange={() =>
                        setStagedFiles((prev) =>
                          prev.map((f) =>
                            f.fileId === file.fileId ? { ...f, selected: !f.selected } : f
                          )
                        )
                      }
                      className="accent-lime-600"
                    />
                    <span className="truncate font-medium">{file.originalName}</span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                    {formatBytes(file.sizeBytes)}
                  </span>
                </label>
              ))}
            </div>
          )}

          <div className="space-y-3 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
            <div>
              <label className="mb-1 block font-medium">Opération à appliquer au lot</label>
              <select
                value={operation}
                onChange={(e) => handleOperationChange(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="image-convert">Conversion & compression d’images</option>
                <option value="video-convert">Conversion & compression vidéo</option>
                <option value="video-extract-audio">Extraction audio depuis vidéos</option>
                <option value="audio-convert">Conversion audio</option>
                <option value="ocr-extract">OCR local (Images → TXT/DOCX)</option>
                <option value="pdf-to-txt">PDF → TXT (avec OCR si scanné)</option>
                <option value="pdf-to-docx">PDF → DOCX (avec OCR si scanné)</option>
                <option value="doc-convert">Conversion documents texte</option>
                <option value="transcribe">Transcription vocale locale (Whisper)</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-medium">Format cible</label>
                <select
                  value={targetFormat}
                  onChange={(e) => setTargetFormat(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 uppercase dark:border-slate-700 dark:bg-slate-800"
                >
                  {operation === 'image-convert' && (
                    <>
                      <option value="webp">WEBP</option>
                      <option value="png">PNG</option>
                      <option value="jpg">JPG</option>
                      <option value="tiff">TIFF</option>
                    </>
                  )}
                  {operation === 'video-convert' && (
                    <>
                      <option value="mp4">MP4</option>
                      <option value="mkv">MKV</option>
                      <option value="webm">WEBM</option>
                      <option value="mov">MOV</option>
                    </>
                  )}
                  {(operation === 'video-extract-audio' || operation === 'audio-convert') && (
                    <>
                      <option value="mp3">MP3</option>
                      <option value="wav">WAV</option>
                      <option value="aiff">AIFF</option>
                      <option value="aac">AAC</option>
                      <option value="flac">FLAC</option>
                      <option value="ogg">OGG</option>
                    </>
                  )}
                  {operation === 'ocr-extract' && (
                    <>
                      <option value="txt">TXT</option>
                      <option value="docx">DOCX</option>
                    </>
                  )}
                  {operation === 'pdf-to-txt' && <option value="txt">TXT</option>}
                  {operation === 'pdf-to-docx' && <option value="docx">DOCX</option>}
                  {operation === 'doc-convert' && (
                    <>
                      <option value="docx">DOCX</option>
                      <option value="txt">TXT</option>
                      <option value="md">MD</option>
                      <option value="html">HTML</option>
                    </>
                  )}
                  {operation === 'transcribe' && (
                    <>
                      <option value="txt">TXT</option>
                      <option value="srt">SRT</option>
                      <option value="vtt">VTT</option>
                      <option value="docx">DOCX</option>
                    </>
                  )}
                </select>
              </div>

              {operation === 'image-convert' && (
                <div>
                  <label className="mb-1 block font-medium">Qualité ({quality}%)</label>
                  <input
                    type="range"
                    min={20}
                    max={100}
                    value={quality}
                    onChange={(e) => setQuality(Number(e.target.value))}
                    className="mt-2.5 w-full accent-lime-600"
                  />
                </div>
              )}

              {operation === 'video-convert' && (
                <div>
                  <label className="mb-1 block font-medium">Profil vidéo</label>
                  <select
                    value={videoPreset}
                    onChange={(e) => setVideoPreset(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="standard">Standard</option>
                    <option value="compact">Taille réduite</option>
                    <option value="high">Haute qualité</option>
                  </select>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={selectedCount === 0}
              onClick={() => void handleStartBatch()}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-lime-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-lime-700 disabled:opacity-50"
            >
              <Layers className="h-4 w-4" />
              <span>Ajouter et démarrer ({selectedCount} fichier(s))</span>
            </button>

            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
          </div>
        </div>

        {/* Right: Active Queue & Global Progress */}
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 xl:col-span-7">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              File d’exécution
            </h2>
            {batchState && (
              <div className="flex items-center gap-3 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                <span>Terminées : {batchState.stats.completed}/{batchState.stats.total}</span>
                <span>Progression globale : {batchState.stats.globalProgress} %</span>
              </div>
            )}
          </div>

          {batchState && batchState.stats.total > 0 && (
            <div className="h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className="h-full bg-lime-600 transition-all duration-200"
                style={{ width: `${batchState.stats.globalProgress}%` }}
              />
            </div>
          )}

          {!batchState || batchState.jobs.length === 0 ? (
            <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/40">
              La file de traitement par lots est vide.
            </div>
          ) : (
            <div className="max-h-96 space-y-2 overflow-y-auto">
              {batchState.jobs.map((job) => (
                <div
                  key={job.id}
                  className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900 dark:text-white">
                        {job.sourceName}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {job.operation} ·{' '}
                        {job.status === 'completed'
                          ? 'Terminé'
                          : job.status === 'running'
                          ? `En cours (${job.progress}%)`
                          : job.status === 'pending'
                          ? 'En attente'
                          : job.status === 'cancelled'
                          ? 'Annulé'
                          : 'Échec'}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {job.status === 'completed' && job.outputUrl && (
                        <a
                          href={`${job.outputUrl}?download=1`}
                          download={job.outputFilename}
                          className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                        >
                          <Download className="h-3 w-3" />
                          <span>Télécharger</span>
                        </a>
                      )}
                      {(job.status === 'running' || job.status === 'pending') && (
                        <button
                          type="button"
                          onClick={() => void studioApi.cancelBatchJob(job.id).then(onRefreshBatch)}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-medium hover:bg-slate-100 dark:border-slate-700"
                        >
                          <Square className="h-3 w-3" />
                          <span>Annuler</span>
                        </button>
                      )}
                      {(job.status === 'failed' || job.status === 'cancelled') && (
                        <button
                          type="button"
                          onClick={() => void studioApi.retryBatchJob(job.id).then(onRefreshBatch)}
                          className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-100"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Relancer</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {job.status === 'running' && (
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      <div
                        className="h-full bg-lime-600 transition-all"
                        style={{ width: `${job.progress}%` }}
                      />
                    </div>
                  )}

                  {job.error && (
                    <p className="mt-1.5 flex items-center gap-1 text-[11px] text-red-600 dark:text-red-400">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>{job.error}</span>
                    </p>
                  )}
                  {job.status === 'completed' && (
                    <p className="mt-1 flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {job.outputFilename} · {formatBytes(job.fileSizeBytes || 0)}
                      </span>
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
