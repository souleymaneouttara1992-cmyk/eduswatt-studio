import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Clapperboard,
  Download,
  Layers,
  Loader2,
  Music,
  Square,
  Trash2,
} from 'lucide-react';
import { formatBytes, formatDuration, Translations } from '../i18n/translations';
import { studioApi } from '../services/api';
import { ActiveTaskPublic, UploadedFile } from '../types/studio';
import { FileDropzone } from './FileDropzone';

interface VideoStudioProps {
  t: Translations;
  defaultPreset: 'high' | 'standard' | 'compact' | 'share' | 'custom';
  onOperationCompleted: () => void;
}

interface VideoMeta {
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  videoCodec: string;
  audioCodec: string;
  bitrateKbps: number;
  sizeBytes: number;
  format: string;
  hasAudio: boolean;
}

export function VideoStudio({ t, defaultPreset, onOperationCompleted }: VideoStudioProps) {
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [metaMap, setMetaMap] = useState<Record<string, VideoMeta>>({});
  const [mode, setMode] = useState<'convert' | 'extract-audio' | 'capture-frame' | 'merge'>('convert');

  // Parameters
  const [targetFormat, setTargetFormat] = useState('mp4');
  const [audioTargetFormat, setAudioTargetFormat] = useState('mp3');
  const [frameFormat, setFrameFormat] = useState('png');
  const [preset, setPreset] = useState(defaultPreset || 'standard');
  const [resolution, setResolution] = useState('original');
  const [videoBitrateKbps, setVideoBitrateKbps] = useState<string>('');
  const [startTimeSec, setStartTimeSec] = useState<string>('');
  const [endTimeSec, setEndTimeSec] = useState<string>('');
  const [frameTimestampSec, setFrameTimestampSec] = useState(1);

  const [task, setTask] = useState<ActiveTaskPublic | null>(null);
  const [error, setError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const selectedFile = files.find((f) => f.fileId === selectedId) || null;
  const selectedMeta = selectedFile ? metaMap[selectedFile.fileId] : undefined;

  useEffect(() => {
    if (!selectedFile || metaMap[selectedFile.fileId]) return;
    void studioApi
      .probeVideo(selectedFile.fileId)
      .then(({ info }) => {
        setMetaMap((prev) => ({ ...prev, [selectedFile.fileId]: info as unknown as VideoMeta }));
      })
      .catch((err) => setError((err as Error).message));
  }, [selectedFile, metaMap]);

  useEffect(() => {
    if (!task || task.status !== 'running') return;
    const timer = setInterval(async () => {
      try {
        const latest = await studioApi.getTask(task.id);
        setTask(latest);
        if (latest.status === 'completed') {
          onOperationCompleted();
        } else if (latest.status === 'failed') {
          setError(latest.error || 'Échec du traitement vidéo.');
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 600);
    return () => clearInterval(timer);
  }, [task, onOperationCompleted]);

  const handleStart = async () => {
    setError(null);
    try {
      if (mode === 'merge') {
        if (files.length < 2) {
          setError('Importez au moins 2 vidéos pour utiliser la fusion.');
          return;
        }
        const { taskId } = await studioApi.startVideoMerge(
          files.map((f) => f.fileId),
          targetFormat
        );
        const initial = await studioApi.getTask(taskId);
        setTask(initial);
        return;
      }

      if (!selectedFile) return;
      const fmt =
        mode === 'extract-audio'
          ? audioTargetFormat
          : mode === 'capture-frame'
          ? frameFormat
          : targetFormat;

      const { taskId } = await studioApi.startVideoProcess(selectedFile.fileId, {
        mode,
        targetFormat: fmt,
        preset,
        resolution,
        videoBitrateKbps: videoBitrateKbps ? Number(videoBitrateKbps) : undefined,
        startTimeSec: startTimeSec ? Number(startTimeSec) : undefined,
        endTimeSec: endTimeSec ? Number(endTimeSec) : undefined,
        frameTimestampSec,
      });
      const initial = await studioApi.getTask(taskId);
      setTask(initial);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleStop = async () => {
    if (!task) return;
    await studioApi.cancelTask(task.id);
    const updated = await studioApi.getTask(task.id);
    setTask(updated);
  };

  const resultObj = task?.status === 'completed' ? (task.result as Record<string, unknown>) : null;
  const outputUrl = resultObj ? String(resultObj.outputUrl || '') : '';
  const outputFilename = resultObj ? String(resultObj.outputFilename || '') : '';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            {t.nav.video}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Conversion, compression, découpage, fusion, extraction audio et capture d’image via FFmpeg local
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-800">
          {[
            { id: 'convert', label: 'Convertir & Compresser', icon: Clapperboard },
            { id: 'extract-audio', label: 'Extraire l’audio', icon: Music },
            { id: 'capture-frame', label: 'Capture image', icon: Camera },
            { id: 'merge', label: 'Fusionner', icon: Layers },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setMode(id as typeof mode)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                mode === id
                  ? 'bg-white text-emerald-700 shadow-xs dark:bg-slate-900 dark:text-emerald-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      <FileDropzone
        accept="video/*,.mp4,.avi,.mov,.mkv,.webm"
        onFilesImported={(imported) => {
          setFiles((prev) => [...prev, ...imported]);
          if (!selectedId && imported[0]) setSelectedId(imported[0].fileId);
          setError(null);
        }}
        t={t}
        helperText="Formats supportés : MP4, AVI, MOV, MKV, WEBM · Moteur FFmpeg intégré localement"
      />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left: Files & Settings */}
        <div className="space-y-4 xl:col-span-5">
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
                  }}
                  className="text-xs text-slate-500 hover:text-red-600"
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
              <div className="max-h-44 space-y-1.5 overflow-y-auto">
                {files.map((file) => {
                  const meta = metaMap[file.fileId];
                  const active = file.fileId === selectedId;
                  return (
                    <div
                      key={file.fileId}
                      onClick={() => setSelectedId(file.fileId)}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                        active
                          ? 'border-emerald-600 bg-emerald-50/70 dark:border-emerald-500 dark:bg-emerald-950/30'
                          : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                          {file.originalName}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatBytes(file.sizeBytes)}
                          {meta
                            ? ` · ${formatDuration(meta.durationSec)} · ${meta.width}×${meta.height} · ${meta.videoCodec}`
                            : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setFiles((prev) => prev.filter((f) => f.fileId !== file.fileId));
                          if (selectedId === file.fileId) setSelectedId(null);
                        }}
                        className="rounded p-1 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Parameters */}
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              {t.common.parameters}
            </h2>

            {(mode === 'convert' || mode === 'merge') && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block font-medium">Format de sortie</label>
                    <select
                      value={targetFormat}
                      onChange={(e) => setTargetFormat(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800"
                    >
                      <option value="mp4">MP4 (H.264 / AAC)</option>
                      <option value="mkv">MKV (Matroska)</option>
                      <option value="mov">MOV (QuickTime)</option>
                      <option value="avi">AVI (MPEG-4)</option>
                      <option value="webm">WEBM (VP9 / Opus)</option>
                    </select>
                  </div>

                  {mode === 'convert' && (
                    <div>
                      <label className="mb-1 block font-medium">Profil d’exportation</label>
                      <select
                        value={preset}
                        onChange={(e) => setPreset(e.target.value as typeof preset)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800"
                      >
                        <option value="high">Haute qualité (CRF 18)</option>
                        <option value="standard">Qualité standard (CRF 23)</option>
                        <option value="compact">Taille réduite (720p max)</option>
                        <option value="share">Optimisé partage rapide</option>
                        <option value="custom">Profil personnalisé</option>
                      </select>
                    </div>
                  )}
                </div>

                {mode === 'convert' && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block font-medium">Résolution</label>
                      <select
                        value={resolution}
                        onChange={(e) => setResolution(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800"
                      >
                        <option value="original">Originale</option>
                        <option value="1920x1080">1080p (1920×1080)</option>
                        <option value="1280x720">720p (1280×720)</option>
                        <option value="854x480">480p (854×480)</option>
                        <option value="640x360">360p (640×360)</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block font-medium">Débit vidéo (kbps, opt.)</label>
                      <input
                        type="number"
                        placeholder="Auto (CRF)"
                        value={videoBitrateKbps}
                        onChange={(e) => setVideoBitrateKbps(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>
                  </div>
                )}
              </>
            )}

            {mode === 'extract-audio' && (
              <div>
                <label className="mb-1 block font-medium">Format audio de sortie</label>
                <select
                  value={audioTargetFormat}
                  onChange={(e) => setAudioTargetFormat(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="mp3">MP3 (192 kbps)</option>
                  <option value="wav">WAV (PCM sans perte)</option>
                  <option value="aiff">AIFF (PCM Studio)</option>
                  <option value="aac">AAC (M4A)</option>
                  <option value="flac">FLAC (Sans perte)</option>
                  <option value="ogg">OGG (Vorbis)</option>
                </select>
              </div>
            )}

            {mode === 'capture-frame' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Instant (secondes)</label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      min={0}
                      step={0.5}
                      value={frameTimestampSec}
                      onChange={(e) => setFrameTimestampSec(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (videoRef.current) {
                          setFrameTimestampSec(Math.round(videoRef.current.currentTime * 10) / 10);
                        }
                      }}
                      className="rounded-lg border border-slate-300 px-2 py-1 text-[11px] font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      Lecteur
                    </button>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block font-medium">Format image</label>
                  <select
                    value={frameFormat}
                    onChange={(e) => setFrameFormat(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="png">PNG</option>
                    <option value="jpg">JPG</option>
                  </select>
                </div>
              </div>
            )}

            {(mode === 'convert' || mode === 'extract-audio') && (
              <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                <div>
                  <label className="mb-1 block font-medium">Début découpage (s)</label>
                  <input
                    type="number"
                    min={0}
                    placeholder="0"
                    value={startTimeSec}
                    onChange={(e) => setStartTimeSec(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Fin découpage (s)</label>
                  <input
                    type="number"
                    min={0}
                    placeholder={selectedMeta ? String(selectedMeta.durationSec) : 'Fin'}
                    value={endTimeSec}
                    onChange={(e) => setEndTimeSec(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                disabled={(mode !== 'merge' && !selectedFile) || task?.status === 'running'}
                onClick={() => void handleStart()}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {task?.status === 'running' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Clapperboard className="h-4 w-4" />
                )}
                <span>{mode === 'merge' ? `Fusionner (${files.length})` : t.common.process}</span>
              </button>

              {task?.status === 'running' && (
                <button
                  type="button"
                  onClick={() => void handleStop()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>{t.common.cancel}</span>
                </button>
              )}
            </div>

            {task && task.status === 'running' && (
              <div className="space-y-1.5 pt-1">
                <div className="flex justify-between font-mono text-[11px]">
                  <span>{task.message}</span>
                  <span>
                    {task.progress} % {task.etaSec !== undefined ? `· ~${task.etaSec}s` : ''}
                  </span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full bg-emerald-600 transition-all duration-200"
                    style={{ width: `${task.progress}%` }}
                  />
                </div>
              </div>
            )}

            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
          </div>
        </div>

        {/* Right: Video Preview & Technical Properties */}
        <div className="space-y-4 xl:col-span-7">
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="mb-3 font-display text-sm font-bold text-slate-900 dark:text-white">
              {t.common.preview} & Propriétés techniques
            </h2>

            {!selectedFile ? (
              <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/40">
                {t.common.noFileSelected}
              </div>
            ) : (
              <div className="space-y-4">
                <video
                  ref={videoRef}
                  src={selectedFile.url}
                  controls
                  className="max-h-72 w-full rounded-lg bg-black"
                />

                {selectedMeta && (
                  <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-800/60">
                      <p className="text-slate-500 dark:text-slate-400">Résolution</p>
                      <p className="mt-0.5 font-mono font-semibold tabular-nums">
                        {selectedMeta.width}×{selectedMeta.height} ({selectedMeta.fps} fps)
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-800/60">
                      <p className="text-slate-500 dark:text-slate-400">Durée</p>
                      <p className="mt-0.5 font-mono font-semibold tabular-nums">
                        {formatDuration(selectedMeta.durationSec)}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-800/60">
                      <p className="text-slate-500 dark:text-slate-400">Codecs</p>
                      <p className="mt-0.5 font-mono font-semibold uppercase">
                        {selectedMeta.videoCodec} / {selectedMeta.audioCodec}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-800/60">
                      <p className="text-slate-500 dark:text-slate-400">Débit</p>
                      <p className="mt-0.5 font-mono font-semibold tabular-nums">
                        {selectedMeta.bitrateKbps} kbps
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {task?.status === 'completed' && outputUrl && (
            <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/30">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs">
                  <p className="font-display font-bold text-emerald-900 dark:text-emerald-200">
                    Fichier généré : {outputFilename}
                  </p>
                  <p className="font-mono text-emerald-800 dark:text-emerald-300 tabular-nums">
                    {formatBytes(Number(resultObj?.sizeBytes || 0))} · Traitement local terminé
                  </p>
                </div>
                <a
                  href={`${outputUrl}?download=1`}
                  download={outputFilename}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <Download className="h-4 w-4" />
                  <span>{t.common.download}</span>
                </a>
              </div>

              {mode === 'capture-frame' ? (
                <img src={outputUrl} alt={outputFilename} className="max-h-56 rounded-lg border border-emerald-200" />
              ) : mode === 'extract-audio' ? (
                <audio src={outputUrl} controls className="w-full" />
              ) : (
                <video src={outputUrl} controls className="max-h-56 w-full rounded-lg bg-black" />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
