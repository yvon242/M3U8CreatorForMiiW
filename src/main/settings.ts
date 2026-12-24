import fs from 'node:fs/promises'
import type { Settings } from '../shared/types'
import { normalizeFolder } from './fsutil'

export async function readSettings(file: string): Promise<Settings> {
  const s = await fs.readFile(file, 'utf8').then((t) => JSON.parse(t) as Partial<Settings>, () => ({}) as Partial<Settings>)
  return clean(s)
}

export function clean(s: Partial<Settings>): Settings {
  return {
    musicDir: normalizeFolder(String(s.musicDir ?? '')),
    playlistsDir: normalizeFolder(String(s.playlistsDir ?? '')),
    pathStyle: s.pathStyle === 'absolute' ? 'absolute' : 'relative'
  }
}
