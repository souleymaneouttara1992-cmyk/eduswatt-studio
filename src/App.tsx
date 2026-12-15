import React, { useEffect, useState } from "react";
import { Moon, Sun, Volume2 } from "lucide-react";
import { DigitalUtilitiesView } from "./components/DigitalUtilitiesView";
import { HelpSynthesisView } from "./components/HelpSynthesisView";
import { OfflineLicensesView } from "./components/OfflineLicensesView";
import { ScientificEditorView } from "./components/ScientificEditorView";
import type { AppSection, LicenseVerificationResult, UiLanguage } from "./types";
import { getSavedActiveLicense, verifyLicenseCertificate } from "./utils/licenseCrypto";

export default function App() {
  const [section, setSection] = useState<AppSection>("help");
  const [utilitySubTab, setUtilitySubTab] = useState<"wav" | "image">("wav");
  const [uiLang, setUiLang] = useState<UiLanguage>("fr");
  const [darkMode, setDarkMode] = useState<boolean>(false);
  const [licenseStatus, setLicenseStatus] = useState<LicenseVerificationResult | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
  }, [darkMode]);

  useEffect(() => {
    verifyLicenseCertificate(getSavedActiveLicense())
      .then((res) => setLicenseStatus(res))
      .catch(() => setLicenseStatus(null));
  }, []);

  const handleNavigate = (nextSection: AppSection, subTab?: string) => {
    setSection(nextSection);
    if (nextSection === "utilities" && (subTab === "wav" || subTab === "image")) {
      setUtilitySubTab(subTab);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const isFr = uiLang === "fr";

  const navItems: Array<{ id: AppSection; labelFr: string; labelEn: string }> = [
    { id: "editor", labelFr: "Éditeur scientifique", labelEn: "Scientific Editor" },
    { id: "utilities", labelFr: "Outils numériques", labelEn: "Digital Utilities" },
    { id: "licenses", labelFr: "Licences hors ligne", labelEn: "Offline Licenses" },
    { id: "help", labelFr: "Aide & Exemples", labelEn: "Help & Examples" },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="no-print bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => handleNavigate("help")}
            className="text-lg font-display font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            EduSwatt AuDIO-Video
          </button>

          {/* Zone 2: 4 Clean Single-Line Navigation Links */}
          <nav
            aria-label={isFr ? "Navigation principale" : "Primary navigation"}
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    active
                      ? "text-blue-700 dark:text-blue-400 border-blue-700 dark:border-blue-400"
                      : "text-slate-600 dark:text-slate-400 border-transparent hover:text-slate-900 dark:hover:text-slate-100"
                  }`}
                >
                  {isFr ? item.labelFr : item.labelEn}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => handleNavigate("help")}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>{isFr ? "Synthèse & Voix haute" : "Summary & Read Aloud"}</span>
            </button>
          </div>
        </div>

        {/* Mobile Nav Row */}
        <nav
          aria-label="Mobile navigation"
          className="md:hidden px-4 py-2 border-t border-slate-100 dark:border-slate-800 flex items-center gap-3 overflow-x-auto"
        >
          {navItems.map((item) => {
            const active = section === item.id;
            return (
              <button
                key={`mob-${item.id}`}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                {isFr ? item.labelFr : item.labelEn}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Workspace Control Strip (Below Header) */}
      <div className="no-print border-b border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/60">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {navItems.find((i) => i.id === section)?.[isFr ? "labelFr" : "labelEn"]}
            </span>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => handleNavigate("licenses")}
              className="hover:underline cursor-pointer"
            >
              {licenseStatus?.valid
                ? `${isFr ? "Licence active" : "Active license"} (${licenseStatus.certificate?.payload.edition})`
                : licenseStatus?.status === "REVOKED"
                  ? isFr
                    ? "Licence révoquée"
                    : "License revoked"
                  : isFr
                    ? "Mode hors ligne (.lic non activée)"
                    : "Offline mode (no .lic active)"}
            </button>
          </div>

          <div className="flex items-center gap-3">
            {/* Bilingual UI Switch */}
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md">
              <button
                type="button"
                onClick={() => setUiLang("fr")}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                  uiLang === "fr"
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                FR
              </button>
              <button
                type="button"
                onClick={() => setUiLang("en")}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                  uiLang === "en"
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                EN
              </button>
            </div>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              aria-label={isFr ? "Basculer le thème" : "Toggle theme"}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{darkMode ? (isFr ? "Clair" : "Light") : isFr ? "Sombre" : "Dark"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Stage */}
      <main className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-8">
        {section === "help" && (
          <HelpSynthesisView uiLang={uiLang} onNavigate={handleNavigate} />
        )}
        {section === "editor" && <ScientificEditorView uiLang={uiLang} />}
        {section === "utilities" && (
          <DigitalUtilitiesView uiLang={uiLang} initialTab={utilitySubTab} />
        )}
        {section === "licenses" && (
          <OfflineLicensesView
            uiLang={uiLang}
            onLicenseChange={(res) => setLicenseStatus(res)}
          />
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="no-print border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>
            EduSwatt AuDIO-Video ·{" "}
            {isFr
              ? "Éditeur scientifique, Utilitaires WAV/Image locaux & Licences .lic"
              : "Scientific Editor, Local WAV/Image Utilities & .lic Offline Licensing"}
          </span>
          <button
            type="button"
            onClick={() => handleNavigate("help")}
            className="text-left sm:text-right hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            {isFr
              ? "Aide & Exemples → Synthèse & Voix haute (FR / EN)"
              : "Help & Examples → Summary & Read Aloud (FR / EN)"}
          </button>
        </div>
      </footer>
    </div>
  );
}
