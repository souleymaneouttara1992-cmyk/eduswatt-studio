import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clapperboard,
  Clock,
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
  HardDrive,
  HelpCircle,
  Image as ImageIcon,
  Info,
  Layers,
  Mic,
  Music,
  Play,
  RefreshCw,
  ShieldCheck,
  Square,
  Upload,
} from 'lucide-react';
import { useState } from 'react';
import { formatBytes, Translations } from '../i18n/translations';
import {
  ActiveTaskPublic,
  BatchState,
  HistoryRecord,
  NavSection,
  SystemDiagnostic,
} from '../types/studio';

interface DashboardHomeProps {
  t: Translations;
  diagnostic: SystemDiagnostic | null;
  recentHistory: HistoryRecord[];
  activeTasks: ActiveTaskPublic[];
  batchState: BatchState | null;
  onNavigate: (section: NavSection) => void;
  onCancelTask: (taskId: string) => void;
  onOpenDocs: () => void;
  onQuickImport: () => void;
}

const MODULE_CARDS: Array<{
  id: NavSection;
  gradient: string;
  icon: typeof ImageIcon;
  descKey: keyof Translations['dashboard']['modules'];
}> = [
  {
    id: 'image',
    gradient: 'from-[#0078FF] to-[#0052CC]',
    icon: ImageIcon,
    descKey: 'imageDesc',
  },
  {
    id: 'video',
    gradient: 'from-[#10B981] to-[#047857]',
    icon: Clapperboard,
    descKey: 'videoDesc',
  },
  {
    id: 'audio',
    gradient: 'from-[#7C3AED] to-[#5B21B6]',
    icon: Music,
    descKey: 'audioDesc',
  },
  {
    id: 'transcription',
    gradient: 'from-[#F59E0B] to-[#C2410C]',
    icon: Mic,
    descKey: 'transcriptionDesc',
  },
  {
    id: 'converter',
    gradient: 'from-[#06B6D4] to-[#0369A1]',
    icon: RefreshCw,
    descKey: 'converterDesc',
  },
  {
    id: 'batch',
    gradient: 'from-[#65A30D] to-[#3F6212]',
    icon: Layers,
    descKey: 'batchDesc',
  },
];

function getHistoryFileIcon(module: HistoryRecord['module']) {
  if (module === 'image') return <FileImage className="h-4.5 w-4.5 text-blue-600 dark:text-blue-400" />;
  if (module === 'video') return <FileVideo className="h-4.5 w-4.5 text-emerald-600 dark:text-emerald-400" />;
  if (module === 'audio' || module === 'transcription')
    return <FileAudio className="h-4.5 w-4.5 text-violet-600 dark:text-violet-400" />;
  return <FileText className="h-4.5 w-4.5 text-cyan-600 dark:text-cyan-400" />;
}

export function DashboardHome({
  t,
  diagnostic,
  recentHistory,
  activeTasks,
  batchState,
  onNavigate,
  onCancelTask,
  onOpenDocs,
  onQuickImport,
}: DashboardHomeProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const runningTask = activeTasks.find((task) => task.status === 'running');
  const runningBatchJob = batchState?.jobs.find((j) => j.status === 'running');
  const completedCount = recentHistory.filter((h) => h.status === 'success').length;

  return (
    <div className="space-y-5">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-slate-200 bg-gradient-to-r from-[#EBF4FF] via-[#F7FBFF] to-[#E6F0FF] dark:border-slate-800 dark:from-slate-900 dark:via-slate-900 dark:to-[#0C2045]">
        <div className="grid grid-cols-1 items-stretch lg:grid-cols-12">
          <div className="relative z-10 flex flex-col justify-center px-7 py-7 lg:col-span-7">
            <h1 className="font-display text-3xl font-bold tracking-tight text-[#0B2559] dark:text-white sm:text-4xl text-balance">
              EduSwatt <span className="font-semibold text-[#0E7AFE] dark:text-sky-400">Studio</span>
            </h1>
            <p className="mt-2 max-w-xl text-base font-medium text-slate-700 dark:text-slate-300">
              {t.dashboard.heroSubtitle}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <div className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-white/85 px-3.5 py-2 text-xs font-semibold text-[#0B2559] dark:border-blue-800/60 dark:bg-slate-800/90 dark:text-sky-200">
                <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>{t.dashboard.offlineBadge}</span>
              </div>
              <button
                type="button"
                onClick={onQuickImport}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0E7AFE] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{t.quickImport}</span>
              </button>
            </div>
          </div>

          <div className="relative hidden min-h-[190px] lg:col-span-5 lg:block">
            {!heroImgFailed ? (
              <img
                src="/src/assets/images/eduswatt_hero_studio_1797521146765.jpg"
                alt="Équipements multimédias d'EduSwatt Studio"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="h-full w-full object-cover object-right dark:opacity-85"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-end bg-gradient-to-l from-blue-600/15 to-transparent pe-8">
                <div className="flex items-center gap-4 text-blue-700/70 dark:text-blue-300/70">
                  <ImageIcon className="h-12 w-12" />
                  <Clapperboard className="h-12 w-12" />
                  <Mic className="h-12 w-12" />
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 6 Module Cards */}
      <section aria-label="Modules principaux" className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {MODULE_CARDS.map(({ id, gradient, icon: Icon, descKey }) => (
          <button
            key={id}
            type="button"
            onClick={() => onNavigate(id)}
            className={`group flex flex-col items-center justify-between rounded-2xl bg-gradient-to-b ${gradient} px-4 py-5 text-center text-white shadow-sm transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500`}
          >
            <div className="flex flex-col items-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-white/15">
                <Icon className="h-7 w-7 text-white" />
              </div>
              <h2 className="font-display text-base font-bold leading-snug text-white">
                {t.nav[id]}
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-white/90">
                {t.dashboard.modules[descKey]}
              </p>
            </div>
            <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-black/20 px-4 py-1.5 text-xs font-semibold text-white transition-colors group-hover:bg-black/30 whitespace-nowrap shrink-0">
              <span>{t.dashboard.accessModule}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </button>
        ))}
      </section>

      {/* 2-Column Workspace: Recent Files + Active Processing */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Recent Files */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-6">
          <div className="mb-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <Clock className="h-4.5 w-4.5 text-[#0B2559] dark:text-sky-400" />
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {t.dashboard.recentFiles}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0E7AFE] hover:underline whitespace-nowrap shrink-0"
            >
              <span>{t.dashboard.seeAll}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {recentHistory.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-4 py-7 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
              {t.dashboard.noRecentFiles}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentHistory.slice(0, 5).map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div className="flex min-w-0 items-center gap-2.5">
                    {getHistoryFileIcon(item.module)}
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                        {item.outputFilename || item.sourceName}
                      </p>
                      <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {item.operationType}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-4 text-slate-500 dark:text-slate-400 tabular-nums font-mono">
                    <span className="hidden sm:inline">
                      {new Date(item.createdAt).toLocaleDateString('fr-FR', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    <span className="w-16 text-end font-semibold text-blue-700 dark:text-blue-400">
                      {formatBytes(item.fileSizeBytes)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Active Processing / Engine Readiness */}
        <section className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-6">
          <div className="mb-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <Play className="h-4.5 w-4.5 text-[#0B2559] dark:text-sky-400" />
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {t.dashboard.activeProcessing}
              </h2>
            </div>
            {batchState && batchState.stats.total > 0 && (
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Lot : {batchState.stats.completed}/{batchState.stats.total}
              </span>
            )}
          </div>

          {runningTask ? (
            <div className="space-y-4">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {runningTask.title} — {runningTask.sourceName}
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{runningTask.message}</p>
              </div>
              <div className="flex items-center gap-3">
                <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-[#0E7AFE] transition-all duration-200"
                    style={{ width: `${runningTask.progress}%` }}
                  />
                </div>
                <span className="w-12 text-end font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                  {runningTask.progress} %
                </span>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>
                  {runningTask.etaSec !== undefined
                    ? `Temps restant estimé : ${runningTask.etaSec} s`
                    : 'Traitement local en cours'}
                </span>
                <button
                  type="button"
                  onClick={() => onCancelTask(runningTask.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-100 px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                >
                  <Square className="h-3 w-3 fill-current" />
                  <span>{t.dashboard.stopTask}</span>
                </button>
              </div>
            </div>
          ) : runningBatchJob ? (
            <div className="space-y-4">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Traitement par lots — {runningBatchJob.sourceName}
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Opération : {runningBatchJob.operation}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-emerald-600 transition-all duration-200"
                    style={{ width: `${batchState?.stats.globalProgress || runningBatchJob.progress}%` }}
                  />
                </div>
                <span className="w-12 text-end font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                  {batchState?.stats.globalProgress || runningBatchJob.progress} %
                </span>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => onNavigate('batch')}
                  className="text-xs font-semibold text-[#0E7AFE] hover:underline"
                >
                  Ouvrir le gestionnaire de lots →
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-300">{t.dashboard.noActiveTask}</p>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-800/60">
                  <p className="text-slate-500 dark:text-slate-400">{t.dashboard.completedOps}</p>
                  <p className="mt-1 font-mono text-base font-bold text-slate-900 dark:text-white tabular-nums">
                    {completedCount}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-800/60">
                  <p className="text-slate-500 dark:text-slate-400">{t.dashboard.tempStorage}</p>
                  <p className="mt-1 font-mono text-base font-bold text-slate-900 dark:text-white tabular-nums">
                    {diagnostic ? formatBytes(diagnostic.resources.tempSizeBytes) : '0 o'}
                  </p>
                </div>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">{t.dashboard.dropHint}</p>
            </div>
          )}
        </section>
      </div>

      {/* Bottom Info & System Diagnostic Strip */}
      <section className="grid grid-cols-1 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900 md:grid-cols-3 md:divide-x md:divide-y-0">
        {/* About */}
        <div className="flex items-start gap-3.5 p-4">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0E7AFE] text-white">
            <Info className="h-5 w-5" />
          </div>
          <div className="text-xs">
            <p className="font-display font-bold text-slate-900 dark:text-white">
              À propos d’EduSwatt Studio
            </p>
            <p className="mt-0.5 text-slate-600 dark:text-slate-400">
              Version 1.0.0 · Licence EduSwatt
            </p>
            <p className="mt-1 inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
              <span>{t.dashboard.developedIn}</span>
              <span aria-label="Drapeau du Burkina Faso" className="inline-flex h-3 w-4.5 overflow-hidden rounded-[2px] border border-slate-300 dark:border-slate-700">
                <span className="flex w-full flex-col">
                  <span className="h-1/2 w-full bg-[#EF2B2D]" />
                  <span className="h-1/2 w-full bg-[#009E49]" />
                </span>
              </span>
            </p>
          </div>
        </div>

        {/* Local Engines Readiness */}
        <div className="flex items-start gap-3.5 p-4">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white ${
              diagnostic?.offlineReady ? 'bg-emerald-600' : 'bg-amber-600'
            }`}
          >
            {diagnostic?.offlineReady ? (
              <CheckCircle2 className="h-5 w-5" />
            ) : (
              <AlertTriangle className="h-5 w-5" />
            )}
          </div>
          <div className="text-xs">
            <p className="font-display font-bold text-slate-900 dark:text-white">
              {diagnostic?.offlineReady ? t.dashboard.systemReady : t.dashboard.systemAttention}
            </p>
            <p className="mt-0.5 text-slate-600 dark:text-slate-400">{t.dashboard.offlineReadyDesc}</p>
            {diagnostic && (
              <p className="mt-1 flex items-center gap-1.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                <HardDrive className="h-3 w-3" />
                <span>
                  {diagnostic.engines.filter((e) => e.ready).length}/{diagnostic.engines.length} moteurs · RAM libre{' '}
                  {diagnostic.resources.freeMemoryMb} Mo
                </span>
              </p>
            )}
          </div>
        </div>

        {/* Help & Documentation */}
        <div className="flex items-start gap-3.5 p-4">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0E7AFE] text-white">
            <HelpCircle className="h-5 w-5" />
          </div>
          <div className="text-xs">
            <p className="font-display font-bold text-slate-900 dark:text-white">
              {t.dashboard.needHelp}
            </p>
            <button
              type="button"
              onClick={onOpenDocs}
              className="mt-1.5 inline-flex items-center gap-1.5 font-semibold text-[#0E7AFE] hover:underline"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>{t.dashboard.openDocs}</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
