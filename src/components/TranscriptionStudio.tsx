import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Mic,
  Play,
  Square,
} from 'lucide-react';
import { formatBytes, formatDuration, Translations } from '../i18n/translations';
import { studioApi } from '../services/api';
import { ActiveTaskPublic, SystemDiagnostic, UploadedFile } from '../types/studio';
import { FileDropzone } from './FileDropzone';

interface TranscriptionStudioProps {
  t: Translations;
  defaultModel: 'tiny' | 'base' | 'small';
  diagnostic: SystemDiagnostic | null;
  onOperationCompleted: () => void;
}

interface TranscriptSegment {
  id: number;
  startSec: number;
  endSec: number;
  text: string;
}

export function TranscriptionStudio({
  t,
  defaultModel,
  diagnostic,
  onOperationCompleted,
}: TranscriptionStudioProps) {
  const [file, setFile] = useState<UploadedFile | null>(null);
  const [modelTier, setModelTier] = useState<'tiny' | 'base' | 'small'>(defaultModel || 'tiny');
  const [language, setLanguage] = useState('auto');
  const [task, setTask] = useState<ActiveTaskPublic | null>(null);
  const [segments, setSegments] = useState<TranscriptSegment[]>([]);
  const [fullText, setFullText] = useState('');
  const [currentTime, setCurrentTime] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [exportInfo, setExportInfo] = useState<{ filename: string; url: string } | null>(null);
  const mediaRef = useRef<HTMLAudioElement | HTMLVideoElement | null>(null);

  useEffect(() => {
    if (!task || task.status !== 'running') return;
    const timer = setInterval(async () => {
      try {
        const latest = await studioApi.getTask(task.id);
        setTask(latest);
        if (latest.status === 'completed' && latest.result) {
          const res = latest.result as { text?: string; segments?: TranscriptSegment[] };
          setSegments(res.segments || []);
          setFullText(res.text || '');
        } else if (latest.status === 'failed') {
          setError(latest.error || 'Échec de la transcription locale.');
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 600);
    return () => clearInterval(timer);
  }, [task]);

  const handleStart = async () => {
    if (!file) return;
    setError(null);
    setExportInfo(null);
    try {
      const { taskId } = await studioApi.startTranscription(file.fileId, modelTier, language);
      setTask(await studioApi.getTask(taskId));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleExport = async (format: 'txt' | 'srt' | 'vtt' | 'docx') => {
    if (!file) return;
    setError(null);
    try {
      const compiledText = segments.length > 0 ? segments.map((s) => s.text).join(' ') : fullText;
      const res = await studioApi.exportTranscription({
        sourceName: file.originalName,
        segments,
        text: compiledText,
        format,
      });
      setExportInfo({ filename: res.outputFilename, url: res.outputUrl });
      onOperationCompleted();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const seekTo = (sec: number) => {
    if (mediaRef.current) {
      mediaRef.current.currentTime = sec;
      void mediaRef.current.play();
    }
  };

  const whisperModels = diagnostic?.whisperModels || [];
  const selectedModelMeta = whisperModels.find((m) => m.id === modelTier);
  const isVideo = file && ['mp4', 'mov', 'mkv', 'webm', 'avi'].includes(file.ext);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          {t.nav.transcription} intelligente (100 % locale)
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Reconnaissance vocale hors connexion par Whisper ONNX · Aucune transmission vers un serveur distant
        </p>
      </div>

      <FileDropzone
        accept="audio/*,video/*,.mp3,.wav,.flac,.aac,.m4a,.ogg,.mp4,.mkv,.mov,.webm"
        multiple={false}
        onFilesImported={(imported) => {
          if (imported[0]) {
            setFile(imported[0]);
            setSegments([]);
            setFullText('');
            setExportInfo(null);
            setError(null);
          }
        }}
        t={t}
        helperText="Importez un fichier audio ou vidéo : l’audio est extrait automatiquement en local (16 kHz mono)"
      />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left: Model & Parameters */}
        <div className="space-y-4 xl:col-span-4">
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Moteur Whisper local & Paramètres
            </h2>

            {file && (
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 dark:border-amber-900/50 dark:bg-amber-950/30">
                <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                  {file.originalName}
                </p>
                <p className="font-mono text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                  {formatBytes(file.sizeBytes)} · {file.ext.toUpperCase()}
                </p>
              </div>
            )}

            <div>
              <label className="mb-1.5 block font-medium text-slate-700 dark:text-slate-300">
                Niveau de modèle local
              </label>
              <div className="space-y-2">
                {(['tiny', 'base', 'small'] as const).map((tier) => {
                  const info = whisperModels.find((m) => m.id === tier);
                  const installed = info?.installed ?? tier === 'tiny';
                  return (
                    <label
                      key={tier}
                      className={`flex cursor-pointer items-start justify-between gap-2 rounded-lg border p-2.5 ${
                        modelTier === tier
                          ? 'border-amber-500 bg-amber-50/60 dark:bg-amber-950/25'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <input
                          type="radio"
                          name="whisperModel"
                          checked={modelTier === tier}
                          onChange={() => setModelTier(tier)}
                          className="mt-0.5 accent-amber-600"
                        />
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white">
                            {info?.label || tier}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {info?.sizeLabel} · {info?.ramRecommendation}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-semibold ${
                          installed ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {installed ? 'Installé' : 'Non installé'}
                      </span>
                    </label>
                  );
                })}
              </div>
              {selectedModelMeta && !selectedModelMeta.installed && (
                <p className="mt-2 text-[11px] text-amber-700 dark:text-amber-400">
                  Ce modèle n’est pas encore présent dans <code>models/whisper</code>. Installez-le depuis Paramètres ou sélectionnez Compact (Tiny).
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                Langue parlée
              </label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="auto">Détection automatique</option>
                <option value="fr">Français</option>
                <option value="en">Anglais</option>
                <option value="ar">Arabe</option>
                <option value="es">Espagnol</option>
                <option value="de">Allemand</option>
              </select>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
              Note de précision : le modèle Compact privilégie la rapidité sur les ordinateurs de 8 Go de RAM. Les noms propres ou enregistrements bruités peuvent nécessiter une relecture manuelle ci-contre.
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={!file || task?.status === 'running'}
                onClick={() => void handleStart()}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-amber-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
              >
                {task?.status === 'running' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Mic className="h-4 w-4" />
                )}
                <span>Transcrire localement</span>
              </button>

              {task?.status === 'running' && (
                <button
                  type="button"
                  onClick={() => void studioApi.cancelTask(task.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 text-xs font-semibold text-red-700"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>{t.common.cancel}</span>
                </button>
              )}
            </div>

            {task?.status === 'running' && (
              <div className="space-y-1.5">
                <div className="flex justify-between font-mono text-[11px]">
                  <span>{task.message}</span>
                  <span>{task.progress} %</span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full bg-amber-600 transition-all duration-200"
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

        {/* Right: Synced Player + Editable Segments + Export */}
        <div className="space-y-4 xl:col-span-8">
          {file && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="mb-2 font-display text-sm font-bold text-slate-900 dark:text-white">
                Lecture synchronisée
              </h2>
              {isVideo ? (
                <video
                  ref={(el) => {
                    mediaRef.current = el;
                  }}
                  src={file.url}
                  controls
                  onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                  className="max-h-56 w-full rounded-lg bg-black"
                />
              ) : (
                <audio
                  ref={(el) => {
                    mediaRef.current = el;
                  }}
                  src={file.url}
                  controls
                  onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                  className="w-full"
                />
              )}
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Segments horodatés & Édition manuelle
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Cliquez sur un horodatage pour écouter le passage correspondant ou modifiez le texte directement.
                </p>
              </div>

              {(segments.length > 0 || fullText) && (
                <div className="flex flex-wrap gap-1.5">
                  {(['txt', 'docx', 'srt', 'vtt'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => void handleExport(fmt)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold uppercase hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      <span>{fmt}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {exportInfo && (
              <div className="mb-3 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
                <span className="inline-flex items-center gap-2 font-medium">
                  <CheckCircle2 className="h-4 w-4" />
                  Exporté : {exportInfo.filename}
                </span>
                <a
                  href={`${exportInfo.url}?download=1`}
                  download={exportInfo.filename}
                  className="inline-flex items-center gap-1 font-semibold underline"
                >
                  <Download className="h-3.5 w-3.5" />
                  Télécharger
                </a>
              </div>
            )}

            {segments.length === 0 && !fullText ? (
              <div className="flex h-52 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/40">
                Importez un média et cliquez sur « Transcrire localement » pour générer les segments.
              </div>
            ) : (
              <div className="max-h-96 space-y-2 overflow-y-auto pe-1">
                {segments.map((seg, idx) => {
                  const isCurrent = currentTime >= seg.startSec && currentTime <= seg.endSec;
                  return (
                    <div
                      key={seg.id}
                      className={`flex items-start gap-2.5 rounded-lg border p-2.5 transition-colors ${
                        isCurrent
                          ? 'border-amber-500 bg-amber-50/70 dark:bg-amber-950/25'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => seekTo(seg.startSec)}
                        title="Lire ce segment"
                        className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded bg-slate-100 px-2 py-1 font-mono text-[11px] font-semibold text-slate-700 hover:bg-amber-100 dark:bg-slate-800 dark:text-slate-300 tabular-nums"
                      >
                        <Play className="h-2.5 w-2.5" />
                        <span>
                          {formatDuration(seg.startSec)} → {formatDuration(seg.endSec)}
                        </span>
                      </button>

                      <textarea
                        rows={2}
                        value={seg.text}
                        onChange={(e) => {
                          const updated = [...segments];
                          updated[idx] = { ...seg, text: e.target.value };
                          setSegments(updated);
                        }}
                        className="w-full resize-none rounded border border-transparent bg-transparent px-2 py-0.5 text-xs text-slate-900 focus:border-slate-300 focus:bg-white focus:outline-none dark:text-slate-100 dark:focus:border-slate-700 dark:focus:bg-slate-950"
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
