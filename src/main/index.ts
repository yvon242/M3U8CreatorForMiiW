import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, protocol, safeStorage } from 'electron'
import type { FolderCheck, PlaylistEntry, Settings, TrackMeta, WiimCommand, WiimDevice, WiimTrack } from '../shared/types'
import { setLanguage, tr, type Language } from '../shared/i18n'
import { describeError, isInside, normalizeFolder } from './fsutil'
import * as library from './library'
import { clearCoverMisses, mediaHandler } from './media'
import { flushCache, getMeta, initCache } from './metadata'
import { migrateProfile } from './migrate'
import * as playlists from './playlists'
import { clean, readSettings, type Stored } from './settings'
import { showSplash } from './splash'
import { pruneCache } from './transcode'
import * as wiim from './wiim'
import icon from '../../build/icon.png?asset'

migrateProfile(app.getPath('userData'))

protocol.registerSchemesAsPrivileged([
  { scheme: 'media', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }
])

let win: BrowserWindow | null = null
let settings: Stored = clean({})
let dirty = false

const data = (...p: string[]): string => path.join(app.getPath('userData'), ...p)

/** Enregistre un canal IPC en traduisant les erreurs système en messages lisibles. */
function handle<A extends unknown[], R>(channel: string, fn: (...args: A) => Promise<R> | R): void {
  ipcMain.handle(channel, async (_e, ...args) => {
    try {
      return await fn(...(args as A))
    } catch (e) {
      throw new Error(describeError(e))
    }
  })
}

/** L'interface ne peut désigner que des chemins situés sous les dossiers configurés. */
function inMusic(p: string): string {
  if (!isInside(settings.musicDir, p)) throw new Error(tr.errOutsideMusic)
  return p
}
function inPlaylists(p: string): string {
  if (!isInside(settings.playlistsDir, p) || !playlists.isPlaylist(p)) {
    throw new Error(tr.errOutsidePlaylists)
  }
  return p
}

function publicSettings(): Settings {
  const { nasSecret, ...rest } = settings
  return { ...rest, hasNasPassword: !!nasSecret }
}
const writeSettings = (): Promise<void> => fs.writeFile(data('settings.json'), JSON.stringify(settings, null, 2))
function encrypt(password: string): string {
  if (!password) return ''
  if (!safeStorage.isEncryptionAvailable()) throw new Error(tr.errEncrypt)
  return safeStorage.encryptString(password).toString('base64')
}
function nasAccount(): wiim.NasAccount {
  if (!settings.nasSecret) return { user: settings.nasUser, password: '' }
  try {
    return { user: settings.nasUser, password: safeStorage.decryptString(Buffer.from(settings.nasSecret, 'base64')) }
  } catch {
    throw new Error(tr.errDecrypt)
  }
}
function wiimHost(): string {
  if (!settings.wiim || !wiim.isLanHost(settings.wiim.host)) throw new Error(tr.errNoWiim)
  return settings.wiim.host
}

/** Relit le nom du WiiM ; s'il ne répond pas, garde le dernier connu. */
async function refreshWiim(): Promise<WiimDevice | null> {
  const before = settings.wiim
  if (!before) return null
  const found = await wiim.probe(before.host).catch(() => null)
  if (found && settings.wiim?.host === found.host && settings.wiim.name !== found.name) {
    settings = { ...settings, wiim: found }
    await writeSettings()
  }
  return settings.wiim
}

async function checkFolder(input: string, writable: boolean): Promise<FolderCheck> {
  const p = normalizeFolder(input)
  const fail = (message: string): FolderCheck => ({ ok: false, message, path: p })
  if (!p) return fail(tr.folderRequired)
  if (/^smb:/i.test(p)) return fail(tr.folderMount)
  if (!path.isAbsolute(p)) return fail(tr.folderAbsolute)
  try {
    await fs.readdir(p)
  } catch (e) {
    return fail(describeError(e))
  }
  if (writable) {
    const probe = path.join(p, `.${randomUUID()}.tmp`)
    try {
      await fs.writeFile(probe, '')
      await fs.rm(probe)
    } catch {
      return fail(tr.folderReadOnly)
    }
  }
  return { ok: true, message: writable ? tr.folderWritable : tr.folderOk, path: p }
}

function registerIpc(): void {
  handle('settings:get', publicSettings)
  handle('settings:set', async (s: Settings, password: string | null) => {
    // La langue a son propre réglage : un formulaire ouvert avant son changement ne l'écrase pas.
    settings = clean({ ...s, language: settings.language }, password === null ? settings.nasSecret : encrypt(password))
    await writeSettings()
    library.clearCaches()
    clearCoverMisses()
    return publicSettings()
  })
  handle('settings:language', async (l: Language) => {
    settings = clean({ ...settings, language: l }, settings.nasSecret)
    setLanguage(settings.language)
    await writeSettings()
  })
  handle('wiim:discover', wiim.discover)
  handle('wiim:probe', wiim.probe)
  handle('wiim:status', () => wiim.status(wiimHost()))
  handle('wiim:command', (c: WiimCommand, value?: number) => wiim.command(wiimHost(), c, value))
  handle('wiim:refresh', refreshWiim)
  handle('wiim:queue', async () => {
    const host = wiimHost()
    const device = await refreshWiim()
    return wiim.readQueue(host, device?.name ?? 'WiiM', settings.musicDir)
  })
  handle('wiim:play', (name: string, tracks: WiimTrack[], index: number, position: number) => {
    for (const t of tracks) inMusic(t.path)
    return wiim.play(wiimHost(), settings.musicDir, nasAccount(), name, tracks, index, position)
  })
  handle('folder:choose', async (current: string) => {
    const r = await dialog.showOpenDialog(win!, {
      properties: ['openDirectory'],
      defaultPath: current || undefined
    })
    return r.canceled ? null : (r.filePaths[0] ?? null)
  })
  handle('folder:check', checkFolder)
  handle('library:list', (p: string) => library.listDir(inMusic(p)))
  handle('library:collect', (p: string) => library.collect(inMusic(p)))
  handle('library:search', (q: string) => library.search(settings.musicDir, q))
  handle('library:refresh', () => {
    library.clearCaches()
    clearCoverMisses()
  })
  handle('library:metadata', async (paths: string[]) => {
    const out: Record<string, TrackMeta> = {}
    await Promise.all(
      paths.map(async (p) => {
        const m = await getMeta(inMusic(p)).catch(() => null)
        if (m) out[p] = m
      })
    )
    return out
  })
  handle('playlists:list', () => playlists.list(settings.playlistsDir))
  handle('playlists:load', (p: string) => playlists.load(inPlaylists(p), settings.musicDir))
  handle('playlists:save', (p: string | null, name: string, entries: PlaylistEntry[]) => {
    for (const e of entries) if (e.path) inMusic(e.path)
    return playlists.save(p && inPlaylists(p), settings.playlistsDir, name, entries, settings.pathStyle)
  })
  handle('playlists:rename', (p: string, name: string) => playlists.rename(inPlaylists(p), name))
  handle('playlists:delete', (p: string) => fs.unlink(inPlaylists(p)))
  ipcMain.on('app:dirty', (_e, d: boolean) => (dirty = d))
  ipcMain.on('app:close', () => win?.destroy())
}

function createWindow(reveal: (w: BrowserWindow) => void): void {
  win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 860,
    minHeight: 560,
    show: false,
    backgroundColor: '#0d1417',
    icon,
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#dfe8e6', height: 44 },
    webPreferences: { preload: path.join(import.meta.dirname, '../preload/index.cjs'), sandbox: true, contextIsolation: true }
  })
  win.removeMenu()
  reveal(win)
  win.on('close', (e) => {
    if (!dirty) return
    e.preventDefault()
    win?.webContents.send('app:close-request')
  })
  win.on('closed', () => (win = null))
  win.webContents.on('render-process-gone', () => (dirty = false))
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void win.loadFile(path.join(import.meta.dirname, '../renderer/index.html'))
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (!win?.isVisible()) return // démarrage en cours
    if (win.isMinimized()) win.restore()
    win.focus()
  })
  void app.whenReady().then(async () => {
    settings = await readSettings(data('settings.json'), app.getLocale())
    setLanguage(settings.language)
    const reveal = showSplash()
    await initCache(data('metadata.json'))
    void pruneCache(data('audio-cache')).catch(() => {})
    protocol.handle(
      'media',
      mediaHandler({ musicDir: () => settings.musicDir, thumbDir: data('thumbs'), audioDir: data('audio-cache') })
    )
    registerIpc()
    createWindow(reveal)
  })
  app.on('window-all-closed', () => void flushCache().finally(() => app.quit()))
}
