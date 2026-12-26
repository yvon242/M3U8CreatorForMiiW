<img src="build/icon.svg" width="96" alt="">

# M3U8 Creator for WiiM

A desktop app for creating and editing M3U8 playlists stored on a NAS (SMB), made for WiiM streamers. It can also send a track or a whole playlist to the WiiM, which then plays straight from the NAS, even with the PC turned off.

The user interface is available in English and French. It follows your system language on first launch, and you can change it in the settings.

> This is an independent project, not affiliated with or endorsed by WiiM. WiiM is a trademark of its respective owner.

## Features

- Browse the music folders on your NAS, with `cover.*` or `folder.*` images shown in place of folder icons
- Build playlists by dragging tracks or whole folders, then reorder them; title, artist, album and duration are read from the files
- Accent-insensitive search across the library
- Built-in player, including formats Chromium cannot decode (ALAC, AIFF, WMA, DSD…), converted on the fly with FFmpeg
- Play on the PC or control the WiiM from the same buttons
- Duplicate a playlist to create a variant of it
- Turn the list currently on the WiiM into a playlist, when its tracks come from your NAS music folder
- Your music files are never modified: on the NAS, the app only writes to the playlists folder

## Install

Download the Windows installer from the [latest release](https://github.com/yvon242/M3U8CreatorForWiiM/releases/latest). It is not code-signed, so Windows SmartScreen may show a warning.

There is no Linux package yet. The code is written to support Linux, but this has not been tested; see [Development](#development) to build it yourself.

## Connecting to the NAS

- **Windows:** use `\\NAS\Share\Music` or a mapped network drive. Windows handles the sign-in, so open the share once in File Explorer and save your credentials.
- **Linux:** mount the share first, then select the mounted folder. For example:
  `sudo mount -t cifs //NAS/Share /mnt/nas -o username=me,uid=$(id -u),iocharset=utf8`

## Playing on the WiiM

1. In the settings, enter the WiiM's IP address or click *Find*.
2. Enter the NAS account the WiiM will use to read your files.
3. Use the *This PC* button at the bottom right to choose the device, send the current track or send the whole playlist.

> [!WARNING]
> The WiiM exposes the NAS username and password in plain text to any device on your local network. Use a dedicated read-only account limited to the music share, never an administrator account. On the PC, the app stores the password encrypted by the operating system.

- The WiiM receives a copy of the playlist. If you edit the playlist, send it again.
- Missing files and radio streams are not sent.

## Playlist format

Playlists are saved as UTF-8 with relative paths by default, such as `../Music/Album/01.flac`. This format has been tested on a WiiM Ultra over SMB. Full paths are available in the settings.

## Shortcuts

| Keys | Action |
|---|---|
| `Ctrl+S` | Save |
| `Ctrl+Z` | Undo |
| `Space` | Play / pause |
| `Delete` | Remove the selected tracks |
| `Alt+↑` / `Alt+↓` | Move the selected tracks |
| `Ctrl+click` / `Shift+click` | Select several tracks |

## Development

Requires Node.js 22.12 or later.

| Command | Description |
|---|---|
| `npm install` | Install dependencies |
| `npm run dev` | Run the app in development mode |
| `npm test` | Run the tests |
| `npm run typecheck` | Check types |
| `npm run dist:win` | Build the Windows installer into `dist/` |
| `npm run dist:linux` | Build the AppImage and `.deb` packages (run on Linux) |

The app is built with Electron, React and TypeScript:

- `src/main`: file access, M3U format, metadata, cover art, FFmpeg conversion, WiiM control
- `src/preload`: the restricted API exposed to the interface
- `src/renderer`: the React interface
- `src/shared`: shared types, helpers and translations (`i18n.ts`)

Converted audio is kept in a local cache, trimmed to 2 GB at startup.

If Vitest reports "failed to find the runner" on Windows, your terminal is probably using a lowercase drive letter. Run `cd` again with an uppercase one, such as `C:\`.

## Third-party software

The installer bundles [FFmpeg](https://ffmpeg.org) through [ffmpeg-static](https://github.com/eugeneware/ffmpeg-static), which is distributed under the GPL-3.0-or-later license.

## License

Copyright (C) 2026 yvon242

M3U8 Creator for WiiM is free software, released under the [GNU General Public License, version 3](LICENSE). It comes with no warranty.
