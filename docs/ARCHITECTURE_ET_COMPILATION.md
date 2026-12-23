# Architecture Technique & Compilation Reproductible — EduSwatt Studio

## Architecture Modulaire

```
├── electron/
│   ├── main.cjs           # Processus principal sécurisé (contextIsolation, sandbox)
│   └── preload.cjs        # Bridge IPC minimal
├── server/
│   ├── app.ts             # Routeur Express API (/api/*) + sécurité des chemins
│   ├── config/paths.ts    # Résolution et validation stricte des chemins
│   ├── db/database.ts     # Base SQLite locale (historique & paramètres)
│   └── services/          # Moteurs autonomes (Image, Vidéo, Audio, Whisper, Traitement par lots)
├── src/                   # Interface React + TypeScript + Tailwind CSS (100% hors ligne via Fontsource)
├── models/whisper/        # Modèles locaux ONNX (Whisper Tiny pré-installé)
├── tests/                 # Suite automatisée Vitest (unitaires, intégration, erreurs, accents)
└── electron-builder.yml   # Configuration installateur Windows 64 bits NSIS (.exe)
```

## Commandes de développement et tests

- Développement local (port 3000) : `npm run dev`
- Vérification TypeScript : `npm run lint`
- Exécution des tests automatisés : `npm test`
- Compilation de l'interface : `npm run build`
- Construction de l'installateur Windows `.exe` (sur poste Windows avec `electron` & `electron-builder` installés) :
  1. `npm install --save-dev electron electron-builder`
  2. `npm run build`
  3. `npx electron-builder --win --x64`
