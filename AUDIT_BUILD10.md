# EduSwatt Studio — correctifs Build 10

## Correctifs appliqués

- Conversion en imports TypeScript explicitement `type` des symboles qui ne doivent pas exister à l'exécution Node : types Express, AppPaths, AppSettings, BatchOperation, AudioInfo et TtsSegmentInput.
- Ajout de `GET /api/health` pour vérifier que le backend Express est réellement prêt.
- Démarrage backend plus robuste : hôte local explicite, vérification des fichiers `server.ts` et `dist/index.html`, écoute avec gestion de l'événement `error`, journalisation des erreurs fatales et arrêt contrôlé.
- Réécriture du démarrage Electron : attente de la route de santé (30 secondes maximum), capture des flux stdout/stderr du backend, surveillance de son arrêt et journal de démarrage dans le dossier utilisateur.
- Suppression du chargement immédiat de l'interface avant disponibilité du backend.
- Affichage d'une page d'erreur de démarrage explicite en cas d'échec, plutôt qu'une fenêtre vide.
- Ajout d'une Error Boundary React pour présenter les erreurs de rendu de l'interface.
- Ajout d'un test de santé du backend dans GitHub Actions avant la génération de l'installateur.
- Ajout des commandes `npm run start:backend` et `npm run desktop` et mise à jour du README en français.

## Contrôles exécutés dans cet environnement

- `node --check electron/main.cjs` : réussi.
- `node --check electron/preload.cjs` : réussi.
- `node --experimental-strip-types --check server.ts` : réussi.
- Vérification syntaxique de tous les fichiers `server/**/*.ts` : réussie.
- Chargement syntaxique YAML du workflow GitHub Actions : réussi.

## Contrôles non exécutés

L'installation npm a dépassé le délai disponible dans l'environnement d'audit. Les dépendances n'ont donc pas été installées et il n'a pas été possible d'exécuter `npm run lint`, `npm test`, `npm run build` ni de produire un installateur Windows réel ici. Le workflow GitHub Actions a été renforcé pour exécuter ces contrôles sur un runner Windows.

Le build doit être considéré comme corrigé au niveau du code source et des contrôles statiques, mais pas encore certifié par un lancement réel de l'installateur Windows. Le résultat final devra être confirmé par une exécution réussie du workflow GitHub Actions et un test sur un PC Windows.


## Correctif Build 11 — Ghostscript sous Windows

- Installation de Ghostscript dans le runner Windows GitHub Actions avant les tests.
- Vérification explicite de `gswin64c.exe` et ajout de son dossier au `PATH` du job.
- Adaptation de `resolveBinary('gs')` : sous Windows, recherche de `gswin64c.exe`, puis `gswin32c.exe`, avant le nom générique.
- Ce correctif rend le test PDF-vers-images compatible avec le nom réel du binaire Ghostscript sous Windows.

À noter : le workflow installe Ghostscript sur le runner de CI. Cela ne l'intègre pas automatiquement dans l'installateur final ; pour la conversion PDF en images sur les PC utilisateurs, Ghostscript doit être installé séparément ou être ajouté explicitement aux ressources distribuées.


## Correctif Build 13 — synthèse vocale Windows

Le filtre FFmpeg `flite=textfile=...` recevait un chemin Windows brut. Les antislashs et le séparateur de lecteur `:` étaient interprétés par le parseur de filtre FFmpeg, provoquant `No option name near ...`. Le chemin est désormais normalisé en `/`, le `:` du lecteur est échappé et le chemin est encadré de guillemets simples dans le filtre. Un test unitaire vérifie les chemins Windows et POSIX.
