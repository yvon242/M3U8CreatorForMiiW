import fs from 'node:fs/promises'
import path from 'node:path'
import { parseFile } from 'music-metadata'
import type { TrackMeta } from '../shared/types'
import { limiter } from './fsutil'

interface Cached {
  mtime: number
  size: number
  meta: TrackMeta
}

const limit = limiter(6)
let cache = new Map<string, Cached>()
let file = ''
let timer: NodeJS.Timeout | null = null

export async function initCache(cacheFile: string): Promise<void> {
  file = cacheFile
  try {
    cache = new Map(Object.entries(JSON.parse(await fs.readFile(file, 'utf8')) as Record<string, Cached>))
  } catch {
    cache = new Map()
  }
}

export async function flushCache(): Promise<void> {
  if (!timer) return
  clearTimeout(timer)
  timer = null
  await fs.writeFile(file, JSON.stringify(Object.fromEntries(cache))).catch(() => {})
}

export function getMeta(p: string): Promise<TrackMeta> {
  return limit(async () => {
    const s = await fs.stat(p)
    const hit = cache.get(p)
    if (hit && hit.mtime === s.mtimeMs && hit.size === s.size) return hit.meta
    const meta = await read(p)
    cache.set(p, { mtime: s.mtimeMs, size: s.size, meta })
    if (file && !timer) timer = setTimeout(() => void flushCache(), 3000)
    return meta
  })
}

async function read(p: string): Promise<TrackMeta> {
  const fallback = path.basename(p, path.extname(p))
  try {
    let m = await parseFile(p, { skipCovers: true })
    // Sans durée dans l'en-tête (certains MP3 VBR), il faut parcourir le fichier.
    if (!m.format.duration) m = await parseFile(p, { skipCovers: true, duration: true })
    return {
      title: m.common.title?.trim() || fallback,
      artist: m.common.artist?.trim() || '',
      album: m.common.album?.trim() || '',
      duration: m.format.duration ?? null,
      codec: m.format.codec ?? ''
    }
  } catch {
    return { title: fallback, artist: '', album: '', duration: null, codec: '' }
  }
}

export async function embeddedCover(p: string): Promise<Uint8Array | null> {
  return limit(async () => {
    const m = await parseFile(p, { duration: false })
    return m.common.picture?.[0]?.data ?? null
  })
}
