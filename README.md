# M3U8 Creator

Application de bureau pour créer et modifier des playlists M3U8 stockées sur un NAS (SMB), destinées à un lecteur WiiM.

## Commandes

| Commande | Effet |
|---|---|
| `npm install` | Installe les dépendances |
| `npm run dev` | Lance l'application en développement |
| `npm test` / `npm run typecheck` | Tests / vérification des types |
| `npm run dist:win` | Produit l'installateur Windows dans `dist/` |
| `npm run dist:linux` | Produit l'AppImage et le `.deb` (à lancer sous Linux) |

Si Vitest affiche « failed to find the runner », le terminal est ouvert sur `c:\` : refaire `cd C:\Dev\M3u8Creator` avec un C majuscule.

## Accès au NAS

- **Windows** : chemins `\\NAS\Partage\Musique`. L'authentification est celle de Windows ; ouvrir le partage une fois dans l'explorateur en mémorisant l'identifiant.
- **Linux** : monter d'abord le partage, puis choisir le dossier monté. Exemple :
  `sudo mount -t cifs //NAS/Partage /mnt/nas -o username=moi,uid=$(id -u),iocharset=utf8`

## Format des playlists

UTF-8 et chemins relatifs (`../Musique/Album/01.flac`) par défaut : format validé sur un WiiM Ultra via SMB.

## Raccourcis

`Ctrl+S` enregistrer · `Ctrl+Z` annuler · `Espace` lecture/pause · `Suppr` retirer · `Alt+↑/↓` déplacer · `Ctrl/Maj+clic` sélection multiple

## Organisation

- `src/main` : accès aux fichiers, format M3U, métadonnées, pochettes, conversion FFmpeg
- `src/preload` : API restreinte exposée à l'interface
- `src/renderer` : interface React
- `src/shared` : types et fonctions communes

L'application n'écrit que dans le dossier des playlists. Les formats que Chromium ne lit pas (ALAC, AIFF, WMA, DSD…) sont convertis en FLAC dans un cache local limité à 2 Go, nettoyé au démarrage.

## Prévu pour la v2

Envoi de la lecture vers le WiiM.
