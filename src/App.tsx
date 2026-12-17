import { useCallback, useEffect, useState } from 'react';
import { TRANSLATIONS } from './i18n/translations';
import { studioApi } from './services/api';
import {
  ActiveTaskPublic,
  AppLanguage,
  AppSettings,
  BatchState,
  HistoryRecord,
  NavSection,
  SystemDiagnostic,
} from './types/studio';
import { AboutDocsView } from './components/AboutDocsView';
import { AudioStudio } from './components/AudioStudio';
import { BatchStudio } from './components/BatchStudio';
import { ConverterStudio } from './components/ConverterStudio';
import { DashboardHome } from './components/DashboardHome';
import { HistoryView } from './components/HistoryView';
import { ImageStudio } from './components/ImageStudio';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import { TopMenuBar } from './components/TopMenuBar';
import { TranscriptionStudio } from './components/TranscriptionStudio';
import { VideoStudio } from './components/VideoStudio';

const DEFAULT_SETTINGS: AppSettings = {
  language: 'fr',
  theme: 'light',
  defaultOutputDir: 'data/outputs',
  maxConcurrentTasks: 2,
  whisperModel: 'tiny',
  ocrLanguages: ['fra', 'eng'],
  defaultVideoPreset: 'standard',
  defaultImageQuality: 85,
  cleanTempOnStartup: false,
};

export default function App() {
  const [section, setSection] = useState<NavSection>('home');
  const [docsDefaultTab, setDocsDefaultTab] = useState<'about' | 'docs'>('about');
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [diagnostic, setDiagnostic] = useState<SystemDiagnostic | null>(null);
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [activeTasks, setActiveTasks] = useState<ActiveTaskPublic[]>([]);
  const [batchState, setBatchState] = useState<BatchState | null>(null);

  const t = TRANSLATIONS[settings.language] || TRANSLATIONS.fr;

  // Apply theme & RTL/LTR direction globally
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.lang = settings.language;
    root.dir = settings.language === 'ar' ? 'rtl' : 'ltr';
  }, [settings.theme, settings.language]);

  const refreshAll = useCallback(async () => {
    try {
      const [sys, hist, tasks, batch] = await Promise.all([
        studioApi.getSystemStatus(),
        studioApi.getHistory({ limit: 100 }),
        studioApi.getTasks(),
        studioApi.getBatch(),
      ]);
      setDiagnostic(sys);
      setHistory(hist.items);
      setActiveTasks(tasks.tasks);
      setBatchState(batch);
    } catch {
      // Handled silently on initial boot
    }
  }, []);

  useEffect(() => {
    void studioApi
      .getSettings()
      .then((s) => setSettings(s))
      .catch(() => {});
    void refreshAll();
  }, [refreshAll]);

  // Poll active tasks when on Home so dashboard progress stays live
  useEffect(() => {
    const hasRunning =
      activeTasks.some((task) => task.status === 'running') ||
      batchState?.jobs.some((j) => j.status === 'running');
    if (!hasRunning) return;
    const timer = setInterval(() => {
      void refreshAll();
    }, 1000);
    return () => clearInterval(timer);
  }, [activeTasks, batchState, refreshAll]);

  const handleLanguageChange = async (language: AppLanguage) => {
    const updated = await studioApi.updateSettings({ language });
    setSettings(updated);
  };

  const handleToggleTheme = async () => {
    const nextTheme = settings.theme === 'light' ? 'dark' : 'light';
    const updated = await studioApi.updateSettings({ theme: nextTheme });
    setSettings(updated);
  };

  const handleCancelTask = async (taskId: string) => {
    await studioApi.cancelTask(taskId);
    void refreshAll();
  };

  const handleOpenDocs = () => {
    setDocsDefaultTab('docs');
    setSection('about');
  };

  const handleQuickImport = () => {
    if (section === 'home') {
      setSection('batch');
    } else {
      // Trigger Ctrl+O dropzone shortcut on current studio
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', ctrlKey: true }));
    }
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#F4F7FB] text-slate-900 dark:bg-[#0B1120] dark:text-slate-100">
      <Sidebar
        active={section}
        onSelect={(next) => {
          if (next === 'about') setDocsDefaultTab('about');
          setSection(next);
        }}
        t={t}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopMenuBar
          activeSection={section}
          language={settings.language}
          theme={settings.theme}
          onNavigate={setSection}
          onChangeLanguage={(l) => void handleLanguageChange(l)}
          onToggleTheme={() => void handleToggleTheme()}
          onOpenQuickImport={handleQuickImport}
          onOpenDocs={handleOpenDocs}
          t={t}
        />

        <main className="flex-1 overflow-y-auto p-5 lg:p-6">
          <div className="mx-auto max-w-[1360px]">
            {section === 'home' && (
              <DashboardHome
                t={t}
                diagnostic={diagnostic}
                recentHistory={history}
                activeTasks={activeTasks}
                batchState={batchState}
                onNavigate={setSection}
                onCancelTask={(id) => void handleCancelTask(id)}
                onOpenDocs={handleOpenDocs}
                onQuickImport={() => setSection('batch')}
              />
            )}

            {section === 'image' && (
              <ImageStudio
                t={t}
                defaultQuality={settings.defaultImageQuality}
                defaultOcrLanguages={settings.ocrLanguages}
                onOperationCompleted={() => void refreshAll()}
              />
            )}

            {section === 'video' && (
              <VideoStudio
                t={t}
                defaultPreset={settings.defaultVideoPreset}
                onOperationCompleted={() => void refreshAll()}
              />
            )}

            {section === 'audio' && (
              <AudioStudio
                t={t}
                onOperationCompleted={() => void refreshAll()}
              />
            )}

            {section === 'transcription' && (
              <TranscriptionStudio
                t={t}
                defaultModel={settings.whisperModel}
                diagnostic={diagnostic}
                onOperationCompleted={() => void refreshAll()}
              />
            )}

            {section === 'converter' && (
              <ConverterStudio
                t={t}
                defaultOcrLanguages={settings.ocrLanguages}
                onOperationCompleted={() => void refreshAll()}
              />
            )}

            {section === 'batch' && (
              <BatchStudio
                t={t}
                batchState={batchState}
                onRefreshBatch={() => void studioApi.getBatch().then(setBatchState)}
                onOperationCompleted={() => void refreshAll()}
              />
            )}

            {section === 'history' && (
              <HistoryView
                t={t}
                items={history}
                onRefresh={() => void studioApi.getHistory({ limit: 100 }).then((r) => setHistory(r.items))}
              />
            )}

            {section === 'settings' && (
              <SettingsView
                t={t}
                settings={settings}
                diagnostic={diagnostic}
                onSettingsUpdated={setSettings}
                onRefreshDiagnostic={() => void studioApi.getSystemStatus().then(setDiagnostic)}
              />
            )}

            {section === 'about' && <AboutDocsView defaultTab={docsDefaultTab} />}
          </div>
        </main>
      </div>
    </div>
  );
}
