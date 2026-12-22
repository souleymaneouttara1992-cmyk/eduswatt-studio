# Documentation Utilisateur — EduSwatt Studio (Version 1.0.0)

**Slogan :** *Apprenons Comprenons Réussirons*  
**Origine :** Développé au Burkina Faso  
**Plateforme cible :** Windows 10 et Windows 11 (64 bits) — Mode local et hors connexion

---

## 1. Présentation du logiciel
**EduSwatt Studio** est un atelier multimédia de bureau tout-en-un conçu pour traiter, convertir, optimiser, transcrire et extraire le texte de vos fichiers directement sur votre ordinateur, sans connexion Internet et sans compte utilisateur.

## 2. Installation sous Windows 10 / 11
1. Exécutez `EduSwatt Studio Setup 1.0.0.exe`.
2. Choisissez votre dossier d’installation (par défaut dans votre profil utilisateur ou `Program Files`).
3. Cochez les options de raccourci Bureau et Menu Démarrer si souhaité.
4. Aucune installation manuelle de Node.js, Python ou FFmpeg n’est requise : tous les moteurs nécessaires sont fournis avec l’application.

## 3. Premier démarrage & Fonctionnement hors connexion
Au premier lancement, ouvrez **Paramètres → Stockage & Moteurs locaux** pour vérifier le voyant « Système prêt » :
- **FFmpeg & FFprobe** : traitement audio et vidéo.
- **Sharp / libvips** : traitement d’images haute précision.
- **Tesseract OCR** : reconnaissance optique locale (`FRA`, `ENG`, `ARA`).
- **Whisper ONNX** : modèle *Compact (Tiny)* pré-installé localement dans `models/whisper`.
- **Ghostscript & PDF.js** : lecture et conversion PDF.
- **SQLite** : base locale pour l’historique et les préférences.

## 4. Guide des modules

### Image Studio
- Formats : PNG, JPG, JPEG, WEBP, BMP, TIFF, AVIF, GIF.
- Fonctions : conversion, compression avec réglage qualité (10–100 %), redimensionnement en pixels ou pourcentage, recadrage manuel, rotation, miroir H/V, luminosité, contraste, netteté, préservation EXIF, prévisualisation avant/après.
- **OCR local** : extraction de texte multilingue (français, anglais, arabe) avec correction d’orientation et export `.txt` ou `.docx`.

### Video Studio
- Formats : MP4, AVI, MOV, MKV, WEBM.
- Fonctions : conversion, profils (*Haute qualité*, *Standard*, *Taille réduite*, *Partage*, *Personnalisé*), résolution, débit personnalisé, découpage début/fin, extraction audio (MP3, WAV, AAC, FLAC, OGG), capture d’image à un instant précis, fusion de plusieurs vidéos.

### Audio Studio
- Formats : MP3, WAV, FLAC, AAC, OGG.
- Fonctions : conversion, débit (96–320 kbps), fréquence d’échantillonnage (16–48 kHz), mono/stéréo, normalisation EBU R128 (`loudnorm`), réduction de bruit (`afftdn`), découpage et fusion.

### Transcription intelligente
- Import audio ou vidéo (extraction audio automatique en 16 kHz mono).
- Trois niveaux de modèles locaux Whisper : **Compact** (~42 Mo, 4 Go RAM), **Intermédiaire** (~78 Mo, 6 Go RAM), **Performant** (~250 Mo, 8 Go RAM).
- Lecture synchronisée avec les segments horodatés, édition manuelle du texte et export **TXT**, **DOCX**, **SRT** et **VTT**.

### Convertisseur
- **PDF → Images** (PNG/JPG, 100 à 300 DPI).
- **Images → PDF** (assemblage multi-pages).
- **PDF → TXT / DOCX** : distingue automatiquement les PDF avec texte sélectionnable des PDF numérisés. Les PDF numérisés passent automatiquement par le pipeline OCR local.
- **Documents texte** : conversion entre DOCX, TXT, MD et HTML.

### Traitement par lots
- Importation multiple, sélection/désélection, file contrôlée (2 tâches simultanées par défaut pour préserver les ordinateurs de 8 Go de RAM), pause, reprise, annulation et relance des tâches échouées.

## 5. Limites techniques connues
- **PDF complexes vers DOCX** : la conversion extrait fidèlement le texte mais les tableaux imbriqués, formules mathématiques et mises en page multi-colonnes sont linéarisés.
- **Transcription sur PC modestes** : le modèle Compact privilégie la rapidité et la faible empreinte mémoire ; une relecture manuelle peut être nécessaire pour les noms propres ou audios très bruités.

## 6. Désinstallation
Utilisez **Paramètres Windows → Applications → EduSwatt Studio → Désinstaller**. Les fichiers de l’application sont supprimés proprement tout en conservant vos documents exportés et données personnelles.


### Dépendance Ghostscript sous Windows

La conversion des pages PDF en images nécessite Ghostscript. Sur Windows, EduSwatt Studio détecte les exécutables `gswin64c.exe` et `gswin32c.exe` dans le `PATH`. Si Ghostscript n'est pas installé, les autres fonctions PDF restent disponibles, mais l'export PDF vers images signale clairement la dépendance manquante. Pour activer cette fonction, installez Ghostscript depuis son site officiel puis redémarrez EduSwatt Studio.
