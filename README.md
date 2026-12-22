# EduSwatt Studio

Application de bureau Windows pour le traitement local de fichiers multimédias et de documents.

## Prérequis de développement

- Windows 10/11 64 bits (pour l'installateur Windows)
- Node.js 22.16 ou version 22 LTS récente
- npm

## Lancer en développement

```bash
npm install --legacy-peer-deps
npm run dev
```

Le serveur de développement est lancé par `tsx` et Vite sert l'interface React.

## Compiler l'interface

```bash
npm run lint
npm test
npm run build
```

## Lancer le backend de production

```bash
npm run start:backend
```

Le serveur écoute par défaut sur `127.0.0.1:3480`. La route `http://127.0.0.1:3480/api/health` doit retourner un objet JSON contenant `"ok": true`.

## Construire l'application Windows

Le workflow GitHub Actions `.github/workflows/build-windows.yml` installe les dépendances, vérifie TypeScript, construit l'interface, prépare les modèles, teste le backend puis génère l'installateur NSIS Windows x64.

Pour lancer le workflow : GitHub → Actions → Build EduSwatt Studio (Windows x64) → Run workflow.

## Données et journaux

Les données utilisateur (base SQLite, fichiers importés et résultats) sont conservées dans le dossier de données de l'application Electron, sous le profil Windows de l'utilisateur. Elles ne sont pas placées dans le dossier d'installation.

Le journal de démarrage Electron est écrit dans :

`<dossier userData Electron>/logs/eduswatt-startup.log` (généralement sous `%APPDATA%` sur Windows).

Le chemin exact dépend du nom de dossier de données attribué par Electron. Le journal contient les erreurs de lancement du backend et du moteur de rendu.

## Dépannage d'une fenêtre vide

1. Fermer EduSwatt Studio et le relancer.
2. Vérifier que le port local `3480` n'est pas déjà utilisé.
3. Ouvrir le journal `eduswatt-startup.log` dans le dossier `logs` du profil utilisateur.
4. Vérifier que l'installateur a été généré par le workflow corrigé et non par un ancien artefact.
5. Transmettre le journal complet au support si le problème persiste.

Le logiciel vérifie désormais `/api/health` avant de charger l'interface. En cas d'échec, une page d'erreur explicative est affichée au lieu d'une fenêtre blanche.
