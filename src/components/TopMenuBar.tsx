import { useEffect, useRef, useState } from 'react';
import { BookOpen, Globe, Moon, Settings, Sun, Upload } from 'lucide-react';
import { Translations } from '../i18n/translations';
import { AppLanguage, AppTheme, NavSection } from '../types/studio';

interface TopMenuBarProps {
  activeSection: NavSection;
  language: AppLanguage;
  theme: AppTheme;
  onNavigate: (section: NavSection) => void;
  onChangeLanguage: (lang: AppLanguage) => void;
  onToggleTheme: () => void;
  onOpenQuickImport: () => void;
  onOpenDocs: () => void;
  t: Translations;
}

export function TopMenuBar({
  activeSection,
  language,
  theme,
  onNavigate,
  onChangeLanguage,
  onToggleTheme,
  onOpenQuickImport,
  onOpenDocs,
  t,
}: TopMenuBarProps) {
  const [openMenu, setOpenMenu] = useState<'file' | 'prefs' | 'help' | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  return (
    <header className="flex h-11 shrink-0 items-center justify-between gap-6 border-b border-slate-200 bg-white px-4 text-xs dark:border-slate-800 dark:bg-slate-900">
      {/* Zone 1: Desktop Application Menu */}
      <div ref={menuRef} className="relative flex items-center gap-1">
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'file' ? null : 'file')}
            className="rounded px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            {t.menuFile}
          </button>
          {openMenu === 'file' && (
            <div className="absolute start-0 top-full z-40 mt-1 w-56 rounded-lg border border-slate-200 bg-white py-1.5 shadow-lg dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  onOpenQuickImport();
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-start text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{t.quickImport}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  onNavigate('batch');
                }}
                className="flex w-full items-center justify-between px-3.5 py-2 text-start text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <span>{t.nav.batch}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  onNavigate('history');
                }}
                className="flex w-full items-center justify-between px-3.5 py-2 text-start text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <span>{t.nav.history}</span>
              </button>
            </div>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'prefs' ? null : 'prefs')}
            className="rounded px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            {t.menuPreferences}
          </button>
          {openMenu === 'prefs' && (
            <div className="absolute start-0 top-full z-40 mt-1 w-56 rounded-lg border border-slate-200 bg-white py-1.5 shadow-lg dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  onNavigate('settings');
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-start text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Settings className="h-3.5 w-3.5" />
                <span>{t.nav.settings}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  onToggleTheme();
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-start text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
                <span>{theme === 'light' ? 'Mode sombre' : 'Mode clair'}</span>
              </button>
            </div>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'help' ? null : 'help')}
            className="rounded px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            {t.menuHelp}
          </button>
          {openMenu === 'help' && (
            <div className="absolute start-0 top-full z-40 mt-1 w-56 rounded-lg border border-slate-200 bg-white py-1.5 shadow-lg dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  onOpenDocs();
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-start text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>{t.dashboard.openDocs}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  onNavigate('about');
                }}
                className="flex w-full items-center justify-between px-3.5 py-2 text-start text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <span>{t.nav.about}</span>
              </button>
            </div>
          )}
        </div>

        <span className="ms-3 hidden text-slate-400 dark:text-slate-500 sm:inline">
          / {t.nav[activeSection]}
        </span>
      </div>

      {/* Zone 2 & 3: Language Switcher + Theme Toggle */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
          <Globe className="ms-1.5 h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
          {(['fr', 'en', 'ar'] as AppLanguage[]).map((lang) => (
            <button
              key={lang}
              type="button"
              onClick={() => onChangeLanguage(lang)}
              className={`rounded px-2 py-0.5 text-[11px] font-semibold uppercase transition-colors whitespace-nowrap shrink-0 ${
                language === lang
                  ? 'bg-white text-blue-700 shadow-xs dark:bg-slate-700 dark:text-blue-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {lang}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === 'light' ? 'Activer le thème sombre' : 'Activer le thème clair'}
          className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
        >
          {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
        </button>
      </div>
    </header>
  );
}
