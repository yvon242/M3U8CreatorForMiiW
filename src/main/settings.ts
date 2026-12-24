import fs from 'node:fs/promises'
import { defaultLanguage } from '../shared/i18n'
import type { Settings } from '../shared/types'
import { normalizeFolder } from './fsutil'

/** Contenu du fichier : le mot de passe NAS n'y figure que chiffré par le système. */
export interface Stored extends Omit<Settings, 'hasNasPassword'> {
  nasSecret: string
}

export async function readSettings(file: string, locale: string): Promise<Stored> {
  const s = await fs.readFile(file, 'utf8').then((t) => JSON.parse(t) as Partial<Stored>, () => ({}) as Partial<Stored>)
  return clean({ ...s, language: s.language ?? defaultLanguage(locale) }, String(s.nasSecret ?? ''))
}

export function clean(s: Partial<Settings>, nasSecret = ''): Stored {
  const host = String(s.wiim?.host ?? '').trim()
  return {
    musicDir: normalizeFolder(String(s.musicDir ?? '')),
    playlistsDir: normalizeFolder(String(s.playlistsDir ?? '')),
    pathStyle: s.pathStyle === 'absolute' ? 'absolute' : 'relative',
    language: s.language === 'en' ? 'en' : 'fr',
    wiim: host ? { host, name: String(s.wiim?.name || 'WiiM') } : null,
    nasUser: String(s.nasUser ?? '').trim(),
    nasSecret
  }
}
