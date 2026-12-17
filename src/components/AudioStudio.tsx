import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Download,
  Layers,
  Loader2,
  MessageSquarePlus,
  Music,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import { formatBytes, formatDuration, Translations } from '../i18n/translations';
import { studioApi } from '../services/api';
import { ActiveTaskPublic, UploadedFile } from '../types/studio';
import { FileDropzone } from './FileDropzone';

interface AudioStudioProps {
  t: Translations;
  onOperationCompleted: () => void;
}

interface AudioMeta {
  durationSec: number;
  codec: string;
  sampleRate: number;
  channels: number;
  bitrateKbps: number;
  sizeBytes: number;
}

interface TtsVoiceOption {
  id: string;
  label: string;
  language: 'fr' | 'en';
  engine: string;
  description: string;
}

interface TtsBlock {
  id: string;
  voiceId: string;
  speed: number;
  text: string;
}

const FALLBACK_VOICES: TtsVoiceOption[] = [
  { id: 'fr-naturelle', label: 'Français — Voix naturelle (Standard)', language: 'fr', engine: 'mms-tts-fra', description: '' },
  { id: 'fr-grave', label: 'Français — Voix grave (Masculine)', language: 'fr', engine: 'mms-tts-fra', description: '' },
  { id: 'fr-claire', label: 'Français — Voix claire (Aiguë)', language: 'fr', engine: 'mms-tts-fra', description: '' },
  { id: 'fr-narrateur', label: 'Français — Narrateur posé', language: 'fr', engine: 'mms-tts-fra', description: '' },
  { id: 'en-slt', label: 'Anglais (US) — Voix féminine (SLT)', language: 'en', engine: 'ffmpeg-flite', description: '' },
  { id: 'en-rms', label: 'Anglais (US) — Voix masculine (RMS)', language: 'en', engine: 'ffmpeg-flite', description: '' },
  { id: 'en-awb', label: 'Anglais (Écosse) — Voix masculine (AWB)', language: 'en', engine: 'ffmpeg-flite', description: '' },
  { id: 'en-kal16', label: 'Anglais (US) — Voix studio (KAL16)', language: 'en', engine: 'ffmpeg-flite', description: '' },
];

export function AudioStudio({ t, onOperationCompleted }: AudioStudioProps) {
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [metaMap, setMetaMap] = useState<Record<string, AudioMeta>>({});
  const [mode, setMode] = useState<'process' | 'merge' | 'tts'>('process');

  // Audio processing parameters
  const [targetFormat, setTargetFormat] = useState<'mp3' | 'wav' | 'aiff' | 'flac' | 'aac' | 'ogg'>('mp3');
  const [bitrateKbps, setBitrateKbps] = useState(192);
  const [sampleRate, setSampleRate] = useState(44100);
  const [channels, setChannels] = useState<1 | 2>(2);
  const [normalizeVolume, setNormalizeVolume] = useState(false);
  const [noiseReduction, setNoiseReduction] = useState(false);
  const [startTimeSec, setStartTimeSec] = useState('');
  const [endTimeSec, setEndTimeSec] = useState('');

  // Text-to-Speech Multi-Voice AIFF parameters
  const [voices, setVoices] = useState<TtsVoiceOption[]>(FALLBACK_VOICES);
  const [ttsBlocks, setTtsBlocks] = useState<TtsBlock[]>([
    {
      id: 'b1',
      voiceId: 'fr-naturelle',
      speed: 1.0,
      text: 'Bienvenue dans EduSwatt Studio. Apprenons, comprenons, réussirons.',
    },
  ]);
  const [ttsOutputFormat, setTtsOutputFormat] = useState<'aiff' | 'wav' | 'mp3' | 'flac' | 'ogg'>('aiff');
  const [ttsSampleRate, setTtsSampleRate] = useState(44100);
  const [ttsBusy, setTtsBusy] = useState(false);
  const [ttsResult, setTtsResult] = useState<{
    outputFilename: string;
    outputUrl: string;
    previewUrl: string;
    info: { durationSec: number; sampleRate: number; channels: number; sizeBytes: number; format: string };
    durationMs: number;
  } | null>(null);

  const [task, setTask] = useState<ActiveTaskPublic | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedFile = files.find((f) => f.fileId === selectedId) || null;
  const selectedMeta = selectedFile ? metaMap[selectedFile.fileId] : undefined;

  useEffect(() => {
    void studioApi
      .getTtsVoices()
      .then((res) => {
        if (res.voices?.length) setVoices(res.voices);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedFile || metaMap[selectedFile.fileId]) return;
    void studioApi
      .probeAudio(selectedFile.fileId)
      .then(({ info }) => {
        setMetaMap((prev) => ({ ...prev, [selectedFile.fileId]: info as unknown as AudioMeta }));
      })
      .catch((err) => setError((err as Error).message));
  }, [selectedFile, metaMap]);

  useEffect(() => {
    if (!task || task.status !== 'running') return;
    const timer = setInterval(async () => {
      try {
        const latest = await studioApi.getTask(task.id);
        setTask(latest);
        if (latest.status === 'completed') onOperationCompleted();
        if (latest.status === 'failed') setError(latest.error || 'Échec du traitement audio.');
      } catch {
        // Ignore transient poll errors
      }
    }, 500);
    return () => clearInterval(timer);
  }, [task, onOperationCompleted]);

  const handleStart = async () => {
    setError(null);
    try {
      if (mode === 'merge') {
        if (files.length < 2) {
          setError('Importez au moins 2 fichiers audio pour les fusionner.');
          return;
        }
        const { taskId } = await studioApi.startAudioMerge(
          files.map((f) => f.fileId),
          { targetFormat, bitrateKbps, sampleRate, channels }
        );
        setTask(await studioApi.getTask(taskId));
        return;
      }

      if (!selectedFile) return;
      const { taskId } = await studioApi.startAudioProcess(selectedFile.fileId, {
        targetFormat,
        bitrateKbps,
        sampleRate,
        channels,
        normalizeVolume,
        noiseReduction,
        startTimeSec: startTimeSec ? Number(startTimeSec) : undefined,
        endTimeSec: endTimeSec ? Number(endTimeSec) : undefined,
      });
      setTask(await studioApi.getTask(taskId));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleSynthesizeTts = async () => {
    setError(null);
    setTtsResult(null);
    const nonEmpty = ttsBlocks.filter((b) => b.text.trim().length > 0);
    if (nonEmpty.length === 0) {
      setError('Saisissez au moins un texte à convertir en voix.');
      return;
    }

    setTtsBusy(true);
    try {
      const res = await studioApi.synthesizeTts({
        segments: nonEmpty.map((b) => ({
          text: b.text,
          voiceId: b.voiceId,
          speed: b.speed,
        })),
        outputFormat: ttsOutputFormat,
        sampleRate: ttsSampleRate,
      });
      setTtsResult(res);
      onOperationCompleted();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setTtsBusy(false);
    }
  };

  const addTtsBlock = () => {
    const nextVoice = ttsBlocks.length % 2 === 1 ? 'fr-grave' : 'fr-claire';
    setTtsBlocks((prev) => [
      ...prev,
      {
        id: `b_${Date.now()}`,
        voiceId: nextVoice,
        speed: 1.0,
        text: '',
      },
    ]);
  };

  const resultObj = task?.status === 'completed' ? (task.result as Record<string, unknown>) : null;
  const outputUrl = resultObj ? String(resultObj.outputUrl || '') : '';
  const outputFilename = resultObj ? String(resultObj.outputFilename || '') : '';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            {t.nav.audio}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Conversion (MP3, WAV, AIFF, FLAC, AAC, OGG), normalisation, réduction de bruit, fusion et synthèse vocale multi-voix AIFF
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => {
              setMode('process');
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
              mode === 'process'
                ? 'bg-white text-violet-700 shadow-xs dark:bg-slate-900 dark:text-violet-400'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Music className="h-3.5 w-3.5" />
            <span>Traiter & Convertir</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('merge');
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
              mode === 'merge'
                ? 'bg-white text-violet-700 shadow-xs dark:bg-slate-900 dark:text-violet-400'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Fusionner les pistes</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('tts');
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
              mode === 'tts'
                ? 'bg-white text-violet-700 shadow-xs dark:bg-slate-900 dark:text-violet-400'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Volume2 className="h-3.5 w-3.5" />
            <span>Synthèse vocale (Voix AIFF)</span>
          </button>
        </div>
      </div>

      {mode === 'tts' ? (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Left: Multi-voice text editor */}
          <div className="space-y-4 xl:col-span-7">
            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    Saisie du texte & Choix des voix
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Saisissez votre texte et choisissez une voix, ou ajoutez plusieurs blocs avec des voix différentes pour créer un dialogue audio AIFF.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addTtsBlock}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-violet-300 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-700 hover:bg-violet-100 dark:border-violet-800 dark:bg-violet-950/40 dark:text-violet-300 whitespace-nowrap shrink-0"
                >
                  <MessageSquarePlus className="h-3.5 w-3.5" />
                  <span>Ajouter une autre voix</span>
                </button>
              </div>

              <div className="space-y-3">
                {ttsBlocks.map((block, index) => (
                  <div
                    key={block.id}
                    className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-display font-bold text-slate-700 dark:text-slate-200">
                        Voix #{index + 1}
                      </span>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={block.voiceId}
                          onChange={(e) =>
                            setTtsBlocks((prev) =>
                              prev.map((b) =>
                                b.id === block.id ? { ...b, voiceId: e.target.value } : b
                              )
                            )
                          }
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
                        >
                          {voices.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.label}
                            </option>
                          ))}
                        </select>

                        <label className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                          <span>Vitesse</span>
                          <select
                            value={block.speed}
                            onChange={(e) =>
                              setTtsBlocks((prev) =>
                                prev.map((b) =>
                                  b.id === block.id ? { ...b, speed: Number(e.target.value) } : b
                                )
                              )
                            }
                            className="rounded border border-slate-300 bg-white px-1.5 py-1 font-mono dark:border-slate-700 dark:bg-slate-900"
                          >
                            <option value={0.8}>0.80×</option>
                            <option value={0.9}>0.90×</option>
                            <option value={1.0}>1.00×</option>
                            <option value={1.15}>1.15×</option>
                            <option value={1.3}>1.30×</option>
                          </select>
                        </label>

                        {ttsBlocks.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setTtsBlocks((prev) => prev.filter((b) => b.id !== block.id))
                            }
                            className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-slate-700"
                            title="Supprimer ce bloc vocal"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <textarea
                      rows={3}
                      value={block.text}
                      onChange={(e) =>
                        setTtsBlocks((prev) =>
                          prev.map((b) =>
                            b.id === block.id ? { ...b, text: e.target.value } : b
                          )
                        )
                      }
                      placeholder="Saisissez le texte à prononcer avec cette voix..."
                      className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs leading-relaxed text-slate-900 focus:border-violet-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Export settings + Generated Audio Preview & AIFF Download */}
          <div className="space-y-4 xl:col-span-5">
            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Exportation vocale locale
              </h2>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Format audio</label>
                  <select
                    value={ttsOutputFormat}
                    onChange={(e) => setTtsOutputFormat(e.target.value as typeof ttsOutputFormat)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-semibold dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="aiff">AIFF (.aiff — PCM Studio)</option>
                    <option value="wav">WAV (.wav — PCM)</option>
                    <option value="mp3">MP3 (.mp3 — 192 kbps)</option>
                    <option value="flac">FLAC (.flac — Sans perte)</option>
                    <option value="ogg">OGG (.ogg — Vorbis)</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-medium">Fréquence</label>
                  <select
                    value={ttsSampleRate}
                    onChange={(e) => setTtsSampleRate(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value={22050}>22 050 Hz</option>
                    <option value={44100}>44 100 Hz (Studio)</option>
                    <option value={48000}>48 000 Hz</option>
                  </select>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                Synthèse 100 % locale : modèle neuronal français MMS-TTS et voix anglaises FFmpeg Flite exécutés sur votre ordinateur, exportés au format AIFF (PCM 16 bits Big-Endian).
              </div>

              <button
                type="button"
                disabled={ttsBusy}
                onClick={() => void handleSynthesizeTts()}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
              >
                {ttsBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Volume2 className="h-4 w-4" />}
                <span>
                  {ttsBusy
                    ? 'Synthèse vocale locale en cours...'
                    : `Générer la voix (${ttsOutputFormat.toUpperCase()})`}
                </span>
              </button>

              {error && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
            </div>

            {ttsResult && (
              <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/30">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs">
                    <p className="font-display font-bold text-emerald-900 dark:text-emerald-200">
                      Voix générée : {ttsResult.outputFilename}
                    </p>
                    <p className="font-mono text-emerald-800 dark:text-emerald-300 tabular-nums">
                      {ttsResult.info.durationSec} s · {formatBytes(ttsResult.info.sizeBytes)} ·{' '}
                      {ttsResult.info.sampleRate} Hz · généré en {(ttsResult.durationMs / 1000).toFixed(1)} s
                    </p>
                  </div>
                  <a
                    href={`${ttsResult.outputUrl}?download=1`}
                    download={ttsResult.outputFilename}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap shrink-0"
                  >
                    <Download className="h-4 w-4" />
                    <span>Télécharger ({ttsOutputFormat.toUpperCase()})</span>
                  </a>
                </div>

                <div>
                  <p className="mb-1 text-[11px] font-medium text-emerald-900 dark:text-emerald-200">
                    Écoute immédiate :
                  </p>
                  <audio src={ttsResult.previewUrl} controls className="w-full" />
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          <FileDropzone
            accept="audio/*,video/*,.mp3,.wav,.aiff,.aif,.flac,.aac,.m4a,.ogg"
            onFilesImported={(imported) => {
              setFiles((prev) => [...prev, ...imported]);
              if (!selectedId && imported[0]) setSelectedId(imported[0].fileId);
              setError(null);
            }}
            t={t}
            helperText="Formats supportés : MP3, WAV, AIFF, FLAC, AAC, OGG · Extraction depuis vidéo également supportée"
          />

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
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
                              ? 'border-violet-600 bg-violet-50/70 dark:border-violet-500 dark:bg-violet-950/30'
                              : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                              {file.originalName}
                            </p>
                            <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {formatBytes(file.sizeBytes)}
                              {meta ? ` · ${formatDuration(meta.durationSec)} · ${meta.sampleRate} Hz` : ''}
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

              <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
                <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  {t.common.parameters}
                </h2>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block font-medium">Format de sortie</label>
                    <select
                      value={targetFormat}
                      onChange={(e) => setTargetFormat(e.target.value as typeof targetFormat)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800"
                    >
                      <option value="mp3">MP3</option>
                      <option value="wav">WAV (PCM)</option>
                      <option value="aiff">AIFF (PCM Studio)</option>
                      <option value="flac">FLAC (Sans perte)</option>
                      <option value="aac">AAC</option>
                      <option value="ogg">OGG (Vorbis)</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-medium">Débit (kbps)</label>
                    <select
                      value={bitrateKbps}
                      onChange={(e) => setBitrateKbps(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono dark:border-slate-700 dark:bg-slate-800"
                    >
                      <option value={96}>96 kbps (Compact)</option>
                      <option value={128}>128 kbps (Standard)</option>
                      <option value={192}>192 kbps (Haute qualité)</option>
                      <option value={320}>320 kbps (Studio)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block font-medium">Fréquence d’échantillonnage</label>
                    <select
                      value={sampleRate}
                      onChange={(e) => setSampleRate(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono dark:border-slate-700 dark:bg-slate-800"
                    >
                      <option value={16000}>16 000 Hz (Voix)</option>
                      <option value={22050}>22 050 Hz</option>
                      <option value={44100}>44 100 Hz (CD)</option>
                      <option value={48000}>48 000 Hz (Vidéo/Pro)</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-medium">Canaux</label>
                    <select
                      value={channels}
                      onChange={(e) => setChannels(Number(e.target.value) as 1 | 2)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800"
                    >
                      <option value={2}>Stéréo (2 canaux)</option>
                      <option value={1}>Mono (1 canal)</option>
                    </select>
                  </div>
                </div>

                {mode === 'process' && (
                  <>
                    <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={normalizeVolume}
                          onChange={(e) => setNormalizeVolume(e.target.checked)}
                          className="accent-violet-600"
                        />
                        <span>Normaliser le volume sonore (EBU R128 loudnorm)</span>
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={noiseReduction}
                          onChange={(e) => setNoiseReduction(e.target.checked)}
                          className="accent-violet-600"
                        />
                        <span>Réduction de bruit de fond (filtre spectral afftdn)</span>
                      </label>
                    </div>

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
                  </>
                )}

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    disabled={(mode === 'process' && !selectedFile) || task?.status === 'running'}
                    onClick={() => void handleStart()}
                    className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
                  >
                    {task?.status === 'running' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Music className="h-4 w-4" />
                    )}
                    <span>{mode === 'merge' ? `Fusionner (${files.length} pistes)` : t.common.process}</span>
                  </button>

                  {task?.status === 'running' && (
                    <button
                      type="button"
                      onClick={() => void studioApi.cancelTask(task.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700"
                    >
                      <Square className="h-3.5 w-3.5 fill-current" />
                      <span>{t.common.cancel}</span>
                    </button>
                  )}
                </div>

                {task?.status === 'running' && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex justify-between font-mono text-[11px]">
                      <span>{task.message}</span>
                      <span>{task.progress} %</span>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      <div
                        className="h-full bg-violet-600 transition-all duration-200"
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

            <div className="space-y-4 xl:col-span-7">
              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <h2 className="mb-3 font-display text-sm font-bold text-slate-900 dark:text-white">
                  Lecteur & Propriétés audio
                </h2>
                {!selectedFile ? (
                  <div className="flex h-48 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/40">
                    {t.common.noFileSelected}
                  </div>
                ) : (
                  <div className="space-y-4">
                    <audio src={selectedFile.url} controls className="w-full" />
                    {selectedMeta && (
                      <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-800/60">
                          <p className="text-slate-500 dark:text-slate-400">Durée</p>
                          <p className="mt-0.5 font-mono font-semibold tabular-nums">
                            {formatDuration(selectedMeta.durationSec)}
                          </p>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-800/60">
                          <p className="text-slate-500 dark:text-slate-400">Échantillonnage</p>
                          <p className="mt-0.5 font-mono font-semibold tabular-nums">
                            {selectedMeta.sampleRate} Hz
                          </p>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-800/60">
                          <p className="text-slate-500 dark:text-slate-400">Canaux</p>
                          <p className="mt-0.5 font-semibold">
                            {selectedMeta.channels === 1 ? 'Mono (1)' : `Stéréo (${selectedMeta.channels})`}
                          </p>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-800/60">
                          <p className="text-slate-500 dark:text-slate-400">Codec / Débit</p>
                          <p className="mt-0.5 font-mono font-semibold uppercase tabular-nums">
                            {selectedMeta.codec} · {selectedMeta.bitrateKbps} kbps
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
                        Audio exporté : {outputFilename}
                      </p>
                      <p className="font-mono text-emerald-800 dark:text-emerald-300 tabular-nums">
                        Traitement local terminé avec succès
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
                  <audio src={outputUrl} controls className="w-full" />
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
