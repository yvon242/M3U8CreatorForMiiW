import type { Language } from './i18n'

export type PathStyle = 'relative' | 'absolute'

export interface Settings {
  musicDir: string
  playlistsDir: string
  pathStyle: PathStyle
  language: Language
  wiim: WiimDevice | null
  /** Compte NAS transmis au WiiM pour qu'il lise les fichiers lui-même. */
  nasUser: string
  /** Le mot de passe lui-même n'est jamais renvoyé à l'interface. */
  hasNasPassword: boolean
}

export interface WiimDevice {
  host: string
  name: string
}

export interface WiimTrack {
  path: string
  title: string
  artist: string
  album: string
}

/** File de lecture du WiiM, ramenée aux fichiers de la bibliothèque. */
export interface WiimQueue {
  /** Vide si le WiiM ne donne pas de nom exploitable. */
  name: string
  tracks: WiimTrack[]
  /** Morceaux hors du dossier de musique, introuvables ou venant d'un service en ligne. */
  skipped: number
}

export type WiimCommand = 'pause' | 'resume' | 'next' | 'prev' | 'seek' | 'volume' | 'mute'

export interface WiimStatus {
  state: 'play' | 'pause' | 'loading' | 'stop'
  position: number
  duration: number | null
  volume: number
  muted: boolean
  title: string
  artist: string
}

export interface Entry {
  name: string
  path: string
}

export interface Listing {
  dirs: Entry[]
  files: Entry[]
}

export interface TrackMeta {
  title: string
  artist: string
  album: string
  duration: number | null
  codec: string
}

/** Une ligne de playlist telle que lue dans le fichier, ou telle qu'à écrire. */
export interface PlaylistEntry {
  /** Chemin local résolu ; null pour un flux ou un fichier introuvable. */
  path: string | null
  /** Texte d'origine, réécrit à l'identique quand `path` est null. */
  raw: string | null
  title: string
  duration: number | null
  /** Directives M3U inconnues précédant l'entrée, conservées telles quelles. */
  extra: string[]
  status: 'ok' | 'missing' | 'stream'
}

export interface FolderCheck {
  ok: boolean
  message: string
  path: string
}

export interface Api {
  platform: string
  getSettings(): Promise<Settings>
  /** `nasPassword` null conserve le mot de passe enregistré. */
  setSettings(s: Settings, nasPassword: string | null): Promise<Settings>
  /** Appliqué et enregistré aussitôt, sans dépendre des autres réglages. */
  setLanguage(l: Language): Promise<void>
  wiimDiscover(): Promise<WiimDevice[]>
  wiimProbe(host: string): Promise<WiimDevice>
  /** Relit le nom de l'appareil, qui a pu changer dans WiiM Home. */
  wiimRefresh(): Promise<WiimDevice | null>
  wiimStatus(): Promise<WiimStatus>
  wiimCommand(c: WiimCommand, value?: number): Promise<void>
  wiimQueue(): Promise<WiimQueue>
  /** Remplace la file du WiiM et lance la lecture ; se termine quand le son a démarré. */
  wiimPlay(name: string, tracks: WiimTrack[], index: number, position: number): Promise<void>
  chooseFolder(current: string): Promise<string | null>
  checkFolder(path: string, writable: boolean): Promise<FolderCheck>
  listDir(path: string): Promise<Listing>
  collectTracks(path: string): Promise<Entry[]>
  search(query: string): Promise<Entry[]>
  refresh(): Promise<void>
  metadata(paths: string[]): Promise<Record<string, TrackMeta>>
  listPlaylists(): Promise<Entry[]>
  loadPlaylist(path: string): Promise<PlaylistEntry[]>
  /** `path` null crée un nouveau fichier et échoue si le nom existe déjà. */
  savePlaylist(path: string | null, name: string, entries: PlaylistEntry[]): Promise<Entry>
  renamePlaylist(path: string, name: string): Promise<Entry>
  deletePlaylist(path: string): Promise<void>
  setDirty(dirty: boolean): void
  closeNow(): void
  onCloseRequest(cb: () => void): () => void
}
