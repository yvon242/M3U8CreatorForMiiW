import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { PathStyle, PlaylistEntry } from '../shared/types'
import { isInside } from './fsutil'

export type ParsedEntry = Omit<PlaylistEntry, 'status'> & { raw: string }

export function decode(buf: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf)
  } catch {
    return new TextDecoder('windows-1252').decode(buf)
  }
}

/** `path` est le chemin candidat, limité à la bibliothèque ; son existence reste à vérifier. */
export function parse(text: string, playlistDir: string, musicDir: string): ParsedEntry[] {
  const out: ParsedEntry[] = []
  let title = ''
  let duration: number | null = null
  let extra: string[] = []
  for (const line of text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/)) {
    if (!line.trim()) continue
    if (line.startsWith('#')) {
      const inf = /^#EXTINF:\s*(-?[\d.]+)?[^,]*,?(.*)$/i.exec(line)
      if (inf) {
        const d = Number(inf[1])
        duration = d > 0 ? d : null
        title = (inf[2] ?? '').trim()
      } else if (!/^#EXTM3U/i.test(line)) extra.push(line)
      continue
    }
    out.push({ path: resolveEntry(line, playlistDir, musicDir), raw: line, title, duration, extra })
    title = ''
    duration = null
    extra = []
  }
  return out
}

export const isStream = (raw: string): boolean => /^(?!file:)[a-z][a-z0-9+.-]+:\/\//i.test(raw)

function resolveEntry(raw: string, playlistDir: string, musicDir: string): string | null {
  if (isStream(raw)) return null
  let p = raw
  if (/^file:/i.test(raw)) {
    try {
      p = fileURLToPath(raw)
    } catch {
      return null
    }
  } else if (process.platform !== 'win32') p = raw.replace(/\\/g, '/')
  const full = path.resolve(playlistDir, p)
  // Hors bibliothèque : jamais ouvert (une playlist ne doit pas pouvoir viser un autre serveur).
  return isInside(musicDir, full) ? full : null
}

export function toPlaylistPath(file: string, playlistDir: string, style: PathStyle): string {
  if (style === 'absolute') return file
  const rel = path.relative(playlistDir, file)
  if (path.isAbsolute(rel)) return file // autre partage : pas de chemin relatif possible
  const p = rel.split(path.sep).join('/')
  return p.startsWith('#') ? './' + p : p
}

const oneLine = (s: string): string => s.replace(/[\r\n]+/g, ' ').trim()

export function serialize(entries: PlaylistEntry[], playlistDir: string, style: PathStyle): string {
  const lines = ['#EXTM3U']
  for (const e of entries) {
    const target = e.path ? toPlaylistPath(e.path, playlistDir, style) : e.raw
    if (!target) continue
    lines.push(...e.extra.map(oneLine))
    if (e.title || e.duration != null) lines.push(`#EXTINF:${e.duration == null ? -1 : Math.round(e.duration)},${oneLine(e.title)}`)
    lines.push(oneLineRaw(target))
  }
  return lines.join('\n') + '\n'
}

function oneLineRaw(p: string): string {
  if (/[\r\n]/.test(p)) throw new Error(`Nom de fichier incompatible avec le format M3U : ${p}`)
  return p
}
