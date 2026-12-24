export type PathStyle = 'relative' | 'absolute'

export interface Settings {
  musicDir: string
  playlistsDir: string
  pathStyle: PathStyle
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
  setSettings(s: Settings): Promise<Settings>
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
