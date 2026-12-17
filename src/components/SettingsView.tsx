import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  HardDrive,
  Loader2,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import { formatBytes, Translations } from '../i18n/translations';
import { studioApi } from '../services/api';
import { AppLanguage, AppSettings, AppTheme, SystemDiagnostic } from '../types/studio';

interface SettingsViewProps {
  t: Translations;
  settings: AppSettings;
  diagnostic: SystemDiagnostic | null;
  onSettingsUpdated: (s: AppSettings) => void;
  onRefreshDiagnostic: () => void;
}

export function SettingsView({
  t,
  settings,
  diagnostic,
  onSettingsUpdated,
  onRefreshDiagnostic,
}: SettingsViewProps) {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [installingTier, setInstallingTier] = useState<'tiny' | 'base' | 'small' | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await studioApi.updateSettings(draft);
      onSettingsUpdated(updated);
      setFeedback('Paramètres enregistrés dans la base SQLite locale.');
    } catch (err) {
      setFeedback((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    const reset = await studioApi.resetSettings();
    setDraft(reset);
    onSettingsUpdated(reset);
    setFeedback('Paramètres restaurés par défaut.');
  };

  const handleCleanupTemp = async () => {
    setCleaning(true);
    setFeedback(null);
    try {
      const res = await studioApi.cleanupTemp();
      onRefreshDiagnostic();
      setFeedback(
        `Nettoyage terminé : ${res.removedFiles} fichier(s) temporaire(s) supprimé(s) (${formatBytes(
          res.freedBytes
        )} libérés).`
      );
    } finally {
      setCleaning(false);
    }
  };

  const handleInstallModel = async (tier: 'tiny' | 'base' | 'small') => {
    setInstallingTier(tier);
    setFeedback(null);
    try {
      await studioApi.installWhisperModel(tier);
      onRefreshDiagnostic();
      setFeedback(`Modèle Whisper (${tier}) installé localement et prêt hors connexion.`);
    } catch (err) {
      setFeedback((err as Error).message);
    } finally {
      setInstallingTier(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            {t.nav.settings} & Diagnostic local
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Configuration persistante, gestion des moteurs hors connexion, modèles Whisper/OCR et espace disque
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleReset()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Restaurer par défaut</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E7AFE] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            <span>Enregistrer</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-medium text-blue-900 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-200">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* General Preferences */}
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 text-xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-6">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Interface & Performance (PC modestes 8 Go RAM)
          </h2>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="mb-1 block font-medium">Langue de l’interface</label>
              <select
                value={draft.language}
                onChange={(e) => setDraft({ ...draft, language: e.target.value as AppLanguage })}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="fr">Français (FR)</option>
                <option value="en">English (EN)</option>
                <option value="ar">العربية (AR - RTL)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium">Thème visuel</label>
              <select
                value={draft.theme}
                onChange={(e) => setDraft({ ...draft, theme: e.target.value as AppTheme })}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="light">Thème clair</option>
                <option value="dark">Thème sombre</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium">Dossier de sortie par défaut</label>
            <input
              type="text"
              value={draft.defaultOutputDir}
              onChange={(e) => setDraft({ ...draft, defaultOutputDir: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="mb-1 block font-medium">Tâches simultanées max (lots)</label>
              <select
                value={draft.maxConcurrentTasks}
                onChange={(e) => setDraft({ ...draft, maxConcurrentTasks: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono dark:border-slate-700 dark:bg-slate-800"
              >
                <option value={1}>1 tâche (Économie RAM max)</option>
                <option value={2}>2 tâches (Recommandé 8 Go)</option>
                <option value={3}>3 tâches</option>
                <option value={4}>4 tâches (CPU multi-cœurs)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium">Profil vidéo par défaut</label>
              <select
                value={draft.defaultVideoPreset}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    defaultVideoPreset: e.target.value as AppSettings['defaultVideoPreset'],
                  })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="high">Haute qualité</option>
                <option value="standard">Standard</option>
                <option value="compact">Taille réduite</option>
                <option value="share">Optimisé partage</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium">
              Qualité d’exportation image par défaut ({draft.defaultImageQuality} %)
            </label>
            <input
              type="range"
              min={20}
              max={100}
              value={draft.defaultImageQuality}
              onChange={(e) => setDraft({ ...draft, defaultImageQuality: Number(e.target.value) })}
              className="w-full accent-[#0E7AFE]"
            />
          </div>

          <label className="flex items-center gap-2 pt-1">
            <input
              type="checkbox"
              checked={draft.cleanTempOnStartup}
              onChange={(e) => setDraft({ ...draft, cleanTempOnStartup: e.target.checked })}
              className="accent-[#0E7AFE]"
            />
            <span>Nettoyer automatiquement les fichiers temporaires au démarrage</span>
          </label>
        </section>

        {/* Storage & Local Engines Diagnostic */}
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 text-xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Stockage & Moteurs locaux
            </h2>
            <button
              type="button"
              disabled={cleaning}
              onClick={() => void handleCleanupTemp()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              {cleaning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              <span>Nettoyer temporaires</span>
            </button>
          </div>

          {diagnostic && (
            <>
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60">
                  <p className="text-slate-500">Temporaires</p>
                  <p className="mt-0.5 font-mono text-sm font-bold tabular-nums">
                    {formatBytes(diagnostic.resources.tempSizeBytes)}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60">
                  <p className="text-slate-500">Exports</p>
                  <p className="mt-0.5 font-mono text-sm font-bold tabular-nums">
                    {formatBytes(diagnostic.resources.outputsSizeBytes)}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60">
                  <p className="text-slate-500">Disque libre</p>
                  <p className="mt-0.5 font-mono text-sm font-bold tabular-nums">
                    {(diagnostic.resources.freeDiskMb / 1024).toFixed(1)} Go
                  </p>
                </div>
              </div>

              {diagnostic.resources.lowMemoryWarning && (
                <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    Mémoire libre faible ({diagnostic.resources.freeMemoryMb} Mo). Conservez 1–2 tâches simultanées maximum.
                  </span>
                </div>
              )}

              <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {diagnostic.engines.map((eng) => (
                  <div key={eng.id} className="flex items-center justify-between gap-2 px-3 py-2">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{eng.name}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{eng.details}</p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 font-mono text-[11px] font-semibold ${
                        eng.ready ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600'
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{eng.ready ? eng.version : 'Indisponible'}</span>
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      </div>

      {/* Whisper & OCR Models Manager */}
      {diagnostic && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 text-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex items-center gap-2">
            <HardDrive className="h-4.5 w-4.5 text-[#0E7AFE]" />
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Modèles locaux de transcription Whisper & langues OCR
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {diagnostic.whisperModels.map((model) => (
              <div
                key={model.id}
                className="flex flex-col justify-between rounded-lg border border-slate-200 p-3.5 dark:border-slate-800"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-slate-900 dark:text-white">{model.label}</p>
                    <span
                      className={`text-[11px] font-semibold ${
                        model.installed ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700'
                      }`}
                    >
                      {model.installed ? 'Installé' : 'Absent'}
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-slate-500">
                    {model.sizeLabel} · {model.ramRecommendation}
                  </p>
                </div>

                <div className="mt-3 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, whisperModel: model.id })}
                    className={`rounded px-2.5 py-1 text-[11px] font-semibold ${
                      draft.whisperModel === model.id
                        ? 'bg-[#0E7AFE] text-white'
                        : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {draft.whisperModel === model.id ? 'Sélectionné' : 'Utiliser par défaut'}
                  </button>

                  {!model.installed && (
                    <button
                      type="button"
                      disabled={installingTier !== null}
                      onClick={() => void handleInstallModel(model.id)}
                      className="inline-flex items-center gap-1 rounded border border-blue-600 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50 dark:text-blue-400"
                    >
                      {installingTier === model.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Download className="h-3 w-3" />
                      )}
                      <span>Installer</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              Langues OCR installées localement :
            </span>
            {diagnostic.ocrLanguages.map((lang) => (
              <span
                key={lang.code}
                className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                  lang.installed ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>
                  {lang.name} ({lang.code.toUpperCase()})
                </span>
              </span>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
