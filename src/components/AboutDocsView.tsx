import { BookOpen, CheckCircle2, ShieldCheck } from 'lucide-react';
import { EduSwattLogo } from './EduSwattLogo';

interface AboutDocsViewProps {
  defaultTab?: 'about' | 'docs';
}

export function AboutDocsView({ defaultTab = 'about' }: AboutDocsViewProps) {
  return (
    <div className="space-y-6">
      {/* Brand Identity Card */}
      <section className="flex flex-col items-start justify-between gap-6 rounded-2xl border border-slate-200 bg-gradient-to-r from-[#0B2559] to-[#0E3A8A] p-6 text-white sm:flex-row sm:items-center">
        <div className="flex items-center gap-4">
          <EduSwattLogo size={68} />
          <div>
            <h1 className="font-display text-2xl font-bold">EduSwatt Studio</h1>
            <p className="text-sm text-sky-200">Apprenons Comprenons Réussirons</p>
            <p className="mt-1.5 text-xs text-slate-200">
              Version 1.0.0 · Licence EduSwatt · Développé au Burkina Faso
            </p>
          </div>
        </div>
        <div className="inline-flex items-center gap-2 rounded-lg bg-white/10 px-4 py-2.5 text-xs font-semibold">
          <ShieldCheck className="h-4.5 w-4.5 text-emerald-400" />
          <span>Traitement 100 % local et hors connexion</span>
        </div>
      </section>

      {/* Complete French User Documentation */}
      <section
        id="documentation"
        className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 text-sm leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
      >
        <div className="flex items-center gap-2.5 border-b border-slate-200 pb-3 dark:border-slate-800">
          <BookOpen className="h-5 w-5 text-[#0E7AFE]" />
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            {defaultTab === 'docs' ? 'Documentation utilisateur complète' : 'Présentation & Guide d’utilisation'}
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="space-y-3">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              1. Présentation & Fonctionnement hors connexion
            </h3>
            <p className="text-xs leading-relaxed">
              EduSwatt Studio réunit dans un seul environnement de bureau les outils essentiels de traitement d’images, de vidéo, d’audio, de transcription vocale et de conversion documentaire. Tous les moteurs (FFmpeg, Sharp/libvips, Tesseract OCR, Whisper ONNX, Ghostscript et SQLite) s’exécutent localement sur votre ordinateur sans aucun envoi de données vers Internet.
            </p>

            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              2. Guide des modules
            </h3>
            <ul className="space-y-1.5 text-xs">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
                <span>
                  <strong>Image Studio</strong> : conversion (PNG, JPG, WEBP, BMP, TIFF, AVIF), redimensionnement (px/%), recadrage, rotation, filtres, et OCR local (Français, Anglais, Arabe).
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                <span>
                  <strong>Video Studio</strong> : profils de compression, conversion MP4/MKV/MOV/AVI/WEBM, extraction audio, découpage, capture d’image et fusion.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-violet-600" />
                <span>
                  <strong>Audio Studio</strong> : conversion MP3/WAV/FLAC/AAC/OGG, normalisation EBU R128, réduction de bruit, découpage et fusion.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>
                  <strong>Transcription</strong> : reconnaissance vocale locale Whisper avec horodatage, édition manuelle et export TXT/DOCX/SRT/VTT.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-600" />
                <span>
                  <strong>Convertisseur</strong> : PDF vers images, images vers PDF, détection automatique PDF natif vs scanné + OCR, DOCX/TXT/MD/HTML.
                </span>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              3. Gestion des ressources & Limites techniques
            </h3>
            <p className="text-xs leading-relaxed">
              Conçu pour les ordinateurs dès 8 Go de RAM sans carte graphique dédiée, EduSwatt Studio limite la file par lots à 2 tâches simultanées par défaut et ne charge qu’un seul modèle d’intelligence artificielle en mémoire à la fois. Les tableaux complexes ou formules mathématiques dans les PDF numérisés sont extraits en texte linéaire et peuvent nécessiter une relecture dans le fichier Word généré.
            </p>

            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              4. Dépannage & Raccourcis clavier
            </h3>
            <ul className="space-y-1 text-xs">
              <li>• <kbd className="rounded border px-1.5 py-0.5 font-mono">Ctrl + O</kbd> : Importer rapidement des fichiers dans le module actif.</li>
              <li>• Si un fichier échoue, vérifiez le format dans Paramètres → Diagnostic local et nettoyez les fichiers temporaires si l’espace disque est faible.</li>
              <li>• Vos fichiers sources originaux ne sont jamais modifiés ni supprimés automatiquement.</li>
            </ul>

            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              5. Licences des moteurs intégrés
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              FFmpeg (LGPL/GPL), Sharp / libvips (Apache-2.0 / LGPL), Tesseract OCR (Apache-2.0), Whisper ONNX / Transformers.js (Apache-2.0), PDF.js (Apache-2.0), pdf-lib & docx (MIT), Electron (MIT).
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
