import type { DialogueLine, RemovedItemSummary, ScientificDoc } from "../types";

export const SAMPLE_LAB_IMAGE_PATH = "/src/assets/images/acoustic_lab_sample_1797345478970.jpg";

export const REMOVED_ITEMS_SYNTHESIS: RemovedItemSummary[] = [
  {
    id: "epub3",
    indexLabel: "01",
    titleFr: "Module « Livre mis en page » (EPUB 3)",
    titleEn: "Book Layout & EPUB 3 Studio",
    summaryFr:
      "Onglet dédié et espace autonome de montage EPUB 3 retirés de la navigation ; remplacés par l’Éditeur scientifique (table des matières automatique) et les exports PDF scientifique / LaTeX.",
    summaryEn:
      "Dedicated Books tab and standalone EPUB 3 authoring workspace removed from navigation; consolidated into the Scientific Editor and Scientific PDF / LaTeX exports.",
    replacementFr: "Éditeur scientifique · Table des matières auto · PDF & LaTeX",
    replacementEn: "Scientific Editor · Auto TOC · Scientific PDF & LaTeX",
    targetSection: "editor",
    actionLabelFr: "Ouvrir l’Éditeur scientifique",
    actionLabelEn: "Open Scientific Editor",
  },
  {
    id: "media-studio",
    indexLabel: "02",
    titleFr: "Studio Média & moteur vidéo externe",
    titleEn: "Media Studio & External Video Engine",
    summaryFr:
      "Onglet Média retiré du menu principal et dépendance vidéo externe supprimée côté serveur ; le nettoyage local des silences audio WAV reste disponible dans Outils numériques.",
    summaryEn:
      "Media tab removed from navigation and external video transcoding stripped from server capabilities; local WAV silence removal remains available in Digital Utilities.",
    replacementFr: "Outils numériques · Nettoyage local des silences WAV",
    replacementEn: "Digital Utilities · Local WAV Silence Removal",
    targetSection: "utilities",
    actionLabelFr: "Ouvrir le nettoyage WAV",
    actionLabelEn: "Open WAV Silence Tool",
  },
  {
    id: "id-photo",
    indexLabel: "03",
    titleFr: "Générateur « Photo d’identité »",
    titleEn: "ID Photo Sheet Generator",
    summaryFr:
      "Planches 4/8/12 portraits (35×45 mm, 50×50 mm) et remplacement d’arrière-plan retirés de la boîte à outils, au profit des outils génériques de recadrage, redimensionnement et compression d’images.",
    summaryEn:
      "4/8/12-photo print sheets and background replacement removed from Digital Utilities, keeping general image cropping, resizing, and compression tools active.",
    replacementFr: "Outils numériques · Recadrage, redimensionnement & compression",
    replacementEn: "Digital Utilities · Image Crop, Resize & Compression",
    targetSection: "utilities",
    actionLabelFr: "Ouvrir les outils d’image",
    actionLabelEn: "Open Image Tools",
  },
  {
    id: "otp-download",
    indexLabel: "04",
    titleFr: "Ancien téléchargement par code OTP",
    titleEn: "Legacy OTP Download Endpoint",
    summaryFr:
      "Ancienne route de téléchargement par code temporaire supprimée (404), remplacée par l’activation, l’import/export .lic et la révocation instantanée des licences hors ligne.",
    summaryEn:
      "Legacy temporary OTP download route permanently removed (404), replaced by offline cryptographic license activation, .lic import/export, and instant revocation.",
    replacementFr: "Licences hors ligne · Certificats .lic & révocation instantanée",
    replacementEn: "Offline Licenses · .lic Certificates & Instant Revocation",
    targetSection: "licenses",
    actionLabelFr: "Gérer les licences .lic",
    actionLabelEn: "Manage .lic Licenses",
  },
];

export const VERIFIED_SAFEGUARDS = [
  {
    id: "server-key",
    fr: "La clé API reste strictement côté serveur et n’est jamais transmise au navigateur.",
    en: "The API key remains strictly server-side and is never transmitted to the browser.",
  },
  {
    id: "validation-ratelimit",
    fr: "Les requêtes de synthèse vocale valident la langue, le type de voix et la taille du texte, avec limitation de débit par adresse IP.",
    en: "Speech synthesis requests validate language, voice type, and text length, with per-IP rate limiting.",
  },
  {
    id: "offline-fallback",
    fr: "En l’absence de connexion ou de clé serveur, la lecture bascule automatiquement sur la synthèse vocale locale du navigateur.",
    en: "When offline or without a server key, playback automatically falls back to local browser speech synthesis.",
  },
];

export const FULL_SYNTHESIS_MONOLOGUE = {
  fr: `Bienvenue dans EduSwatt AuDIO-Video. Voici la synthèse complète des quatre éléments retirés au fil du projet ainsi que les garanties vérifiées de l'architecture.
Premier point : le module Livre mis en page EPUB 3. L'onglet dédié et l'espace autonome de montage EPUB 3 ont été retirés de la navigation. Ils sont remplacés par l'Éditeur scientifique doté d'une table des matières automatique et des exports PDF scientifique et LaTeX.
Deuxième point : le Studio Média et le moteur vidéo externe. L'onglet Média a été retiré du menu principal et la dépendance vidéo externe supprimée côté serveur. Le nettoyage local des silences audio WAV reste pleinement disponible dans Outils numériques.
Troisième point : le générateur Photo d'identité. Les planches de quatre, huit ou douze portraits aux formats trente-cinq par quarante-cinq ou cinquante par cinquante millimètres, ainsi que le remplacement d'arrière-plan, ont été retirés de la boîte à outils au profit des outils génériques de recadrage, redimensionnement et compression d'images.
Quatrième point : l'ancien téléchargement par code OTP. L'ancienne route de téléchargement par code temporaire est définitivement supprimée en erreur quatre cent quatre. Elle est remplacée par l'activation, l'import et l'export de fichiers point lic, ainsi que la révocation instantanée des licences hors ligne.
Enfin, nos garanties vérifiées : la clé API reste strictement côté serveur et n'est jamais transmise au navigateur ; les requêtes de synthèse vocale valident la langue, le type de voix et la taille du texte avec limitation de débit par adresse IP ; et en l'absence de connexion ou de clé serveur, la lecture bascule automatiquement sur la synthèse vocale locale du navigateur.`,
  en: `Welcome to EduSwatt AuDIO-Video. Here is the complete summary of the four items removed during the project alongside our verified architectural safeguards.
First item: the Book Layout and EPUB 3 Studio. The dedicated Books tab and standalone EPUB 3 authoring workspace have been removed from navigation, and consolidated into the Scientific Editor with an automatic table of contents and Scientific PDF and LaTeX exports.
Second item: the Media Studio and External Video Engine. The Media tab has been removed from the main menu and external video transcoding stripped from server capabilities. Local WAV silence removal remains fully active inside Digital Utilities.
Third item: the ID Photo Sheet Generator. The four, eight, and twelve portrait print sheets in thirty-five by forty-five and fifty by fifty millimeters, as well as background replacement, have been removed from Digital Utilities, keeping general image cropping, resizing, and compression tools active.
Fourth item: the Legacy OTP Download Endpoint. The legacy temporary OTP download route has been permanently removed with a four-oh-four response, and replaced by offline cryptographic license activation, dot-lic import and export, and instant revocation.
Finally, our verified safeguards: the API key stays strictly on the server and is never sent to the browser; speech synthesis requests validate language, voice type, and text length with per-IP rate limiting; and when offline or without a server key, playback automatically falls back to local browser speech synthesis.`,
};

export const FULL_SYNTHESIS_DIALOGUE: DialogueLine[] = [
  {
    speaker: "female",
    speakerLabelFr: "Claire (Voix Femme)",
    speakerLabelEn: "Claire (Female Voice)",
    textFr:
      "Bonjour Marc. Faisons le point sur les quatre modules retirés dans EduSwatt AuDIO-Video et sur ce qui les remplace aujourd'hui.",
    textEn:
      "Hello Marcus. Let us review the four modules removed from EduSwatt AuDIO-Video and the streamlined tools that replace them today.",
  },
  {
    speaker: "male",
    speakerLabelFr: "Marc (Voix Homme)",
    speakerLabelEn: "Marcus (Male Voice)",
    textFr:
      "Commençons par le module Livre mis en page EPUB 3. Cet onglet autonome a été retiré de la navigation et consolidé dans l'Éditeur scientifique, avec table des matières automatique et exports PDF scientifique et LaTeX.",
    textEn:
      "Let us begin with the Book Layout and EPUB 3 Studio. That standalone tab was removed from navigation and consolidated into the Scientific Editor, complete with an automatic table of contents and Scientific PDF and LaTeX exports.",
  },
  {
    speaker: "female",
    speakerLabelFr: "Claire (Voix Femme)",
    speakerLabelEn: "Claire (Female Voice)",
    textFr:
      "Côté audiovisuel, l'onglet Studio Média et le moteur vidéo externe ont également été supprimés du serveur. En revanche, le nettoyage local des silences audio WAV reste actif dans Outils numériques.",
    textEn:
      "On the media side, the Media Studio tab and external video transcoding engine were also stripped from the server. However, local WAV silence removal remains right inside Digital Utilities.",
  },
  {
    speaker: "male",
    speakerLabelFr: "Marc (Voix Homme)",
    speakerLabelEn: "Marcus (Male Voice)",
    textFr:
      "Tout à fait. Dans cette même boîte à outils, les planches photo d'identité quatre, huit ou douze portraits et le détourage d'arrière-plan ont été retirés pour privilégier le recadrage, le redimensionnement et la compression générique d'images.",
    textEn:
      "Exactly. In that same utility suite, the four, eight, and twelve portrait ID photo sheets and background replacement were removed in favor of general image cropping, resizing, and compression.",
  },
  {
    speaker: "female",
    speakerLabelFr: "Claire (Voix Femme)",
    speakerLabelEn: "Claire (Female Voice)",
    textFr:
      "Et pour la distribution, l'ancien téléchargement par code temporaire OTP renvoie désormais une erreur quatre cent quatre permanente, remplacée par les licences cryptographiques hors ligne point lic avec révocation instantanée.",
    textEn:
      "And for distribution, the legacy temporary OTP download endpoint now permanently returns a four-oh-four, replaced by offline cryptographic dot-lic licensing with import, export, and instant revocation.",
  },
  {
    speaker: "male",
    speakerLabelFr: "Marc (Voix Homme)",
    speakerLabelEn: "Marcus (Male Voice)",
    textFr:
      "Sans oublier nos garanties vérifiées : la clé API reste strictement sur le serveur, chaque requête valide la langue, la voix et la taille du texte avec limite par IP, et la lecture bascule automatiquement sur le navigateur hors ligne.",
    textEn:
      "Along with our verified safeguards: the API key stays strictly server-side, every synthesis request validates language, voice type, and text size with IP rate limiting, and playback falls back automatically to the browser whenever offline.",
  },
];

export const INITIAL_SCIENTIFIC_DOCS: ScientificDoc[] = [
  {
    id: "doc-acoustics-fr",
    title: "Analyse spectrale et suppression adaptative des silences dans les corpus audio scientifiques",
    authors: "Dr. Claire Moreau, Prof. Marc Laurent",
    affiliation: "Laboratoire d'Acoustique Computationnelle · EduSwatt Research",
    abstractText:
      "Cet article présente une méthode déterministe de détection des intervalles de silence par fenêtre RMS (Root Mean Square) appliquée aux enregistrements WAV PCM 16 bits. L'approche opère intégralement côté client via l'API Web Audio sans transcodage vidéo externe, tout en garantissant la préservation des transitoires d'attaque grâce à une marge acoustique configurable.",
    keywords: "Acoustique numérique, WAV PCM, Détection RMS, Édition scientifique, LaTeX",
    language: "fr",
    updatedAt: "2026-12-15",
    body: `# Introduction et problématique éditoriale

La préparation des corpus sonores destinés à l'enseignement supérieur requiert une chaîne unifiée combinant rédaction structurée et traitement local du signal. La consolidation du workflow au sein d'EduSwatt AuDIO-Video remplace les anciens montages EPUB autonomes par une édition scientifique directement exportable vers LaTeX et PDF académique.

## Objectifs de la normalisation acoustique

Un enregistrement pédagogique brut contient fréquemment des pauses prolongées entre deux phrases. La suppression contrôlée de ces plages améliore le confort d'écoute sans altérer l'intelligibilité ni la prosodie du locuteur.

### Modélisation énergétique par fenêtre glissante

Pour chaque fenêtre temporelle de durée $T_w = 20\\,\\text{ms}$ contenant $N$ échantillons normalisés $x[n] \\in [-1, 1]$, le niveau quadratique moyen en décibels pleine échelle (dBFS) est défini par :

$$L_{\\text{dBFS}} = 20 \\cdot \\log_{10}\\left(\\sqrt{\\frac{1}{N} \\sum_{n=0}^{N-1} x[n]^2} + \\epsilon\\right)$$

Une fenêtre est classée comme silencieuse lorsque $L_{\\text{dBFS}} < \\theta_{\\text{seuil}}$, où $\\theta_{\\text{seuil}}$ est réglé typiquement entre $-45\\,\\text{dB}$ et $-32\\,\\text{dB}$.

# Architecture de préservation des marges

Pour éviter toute troncature brutale des consonnes occlusives en début ou fin d'énoncé, une marge de sécurité $\\tau_{\\text{pad}}$ (entre $40\\,\\text{ms}$ et $150\\,\\text{ms}$) est conservée autour de chaque segment actif détecté.

## Pipeline local dans le navigateur

1. Décodage natif du flux RIFF WAV vers des tampons flottants PCM 32 bits.
2. Détection des segments contigus dépassant la durée minimale de silence $\\tau_{\\text{min}}$.
3. Réassemblage des plages vocales actives et encodage direct en WAV PCM 16 bits.

## Synthèse des garanties de sécurité

La séparation stricte entre traitement local (WAV, recadrage et compression d'images, licences cryptographiques hors ligne) et synthèse vocale serveur protège l'intégrité des clés API tout en maintenant un mode de secours autonome dans le navigateur.`,
  },
  {
    id: "doc-signal-en",
    title: "Client-Side Spectral Gating and Cryptographic Licensing for Offline Educational Suites",
    authors: "Claire Moreau, PhD; Marcus Vance, MSc",
    affiliation: "Applied Audio & Editorial Systems · EduSwatt Institute",
    abstractText:
      "We formalize a zero-dependency client pipeline for real-time WAV silence pruning and ECDSA P-256 offline license verification. By consolidating manuscript authoring into LaTeX-ready exports and eliminating external video transcoding dependencies, the architecture achieves deterministic offline resilience and strict server-side API key isolation.",
    keywords: "PCM Audio, Silence Removal, ECDSA P-256, LaTeX Export, Browser TTS Fallback",
    language: "en",
    updatedAt: "2026-12-15",
    body: `# Architectural Consolidation

Modern academic publishing tools benefit from unifying structured technical writing with reproducible media preprocessing. Rather than maintaining fragmented book-layout or server-side video transcoding pipelines, all core manuscript authoring now feeds directly into an automatic table of contents, Scientific PDF print layouts, and compilable LaTeX source files.

## Windowed RMS Silence Detection

Given a discrete pulse-code modulated signal $x[n]$ sampled at $f_s = 24\\,\\text{kHz}$ or $44.1\\,\\text{kHz}$, short-time frame energy is evaluated across non-overlapping windows of length $N = \\lfloor 0.02 \\cdot f_s \\rfloor$.

$$E_{\\text{dB}}(k) = 10 \\cdot \\log_{10}\\left(\\frac{1}{N} \\sum_{i=0}^{N-1} x[kN + i]^2 + 10^{-12}\\right)$$

### Hysteresis and Edge Padding

Whenever consecutive silent frames span at least $\\tau_{\\text{min}}$, interior frames are pruned while preserving symmetric guard intervals $\\tau_{\\text{pad}}$ around vocal onsets and decays.

# Offline Cryptographic Verification

Legacy temporary OTP download routes introduce fragile online coupling. Signed JSON certificates using Web Crypto ECDSA P-256 signatures allow full offline validation, instant local revocation tracking, and portable dot-lic import and export.

## Server-Side Speech Synthesis Safeguards

When network connectivity and server credentials are available, dual-speaker narration routes through a strict server boundary enforcing language allowlists, voice-type validation, payload size bounds, and per-IP rate limiting.`,
  },
];
