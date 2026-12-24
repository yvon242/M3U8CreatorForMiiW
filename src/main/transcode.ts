import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { tr } from '../shared/i18n'
import { getMeta } from './metadata'

const MAX_CACHE = 2 * 1024 ** 3
const running = new Map<string, Promise<string>>()

export function ffmpegPath(): string {
  const p = createRequire(import.meta.url)('ffmpeg-static') as string | null
  if (!p) throw new Error(tr.errFfmpeg)
  return p.replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep)
}

/** Formats que Chromium ne sait pas décoder. Un .m4a peut être de l'AAC (lisible) ou de l'ALAC. */
export async function needsTranscode(p: string): Promise<boolean> {
  if (/\.(alac|aiff?|wma|dsf|dff|ape|wv)$/i.test(p)) return true
  return /\.m4a$/i.test(p) && /alac/i.test((await getMeta(p)).codec)
}

/** Convertit en FLAC (sans perte) dans le cache local et renvoie le fichier obtenu. */
export async function toFlac(p: string, cacheDir: string): Promise<string> {
  const s = await fs.stat(p)
  const key = createHash('sha1').update(`${p}|${s.mtimeMs}|${s.size}`).digest('hex')
  const out = path.join(cacheDir, key + '.flac')
  const pending = running.get(key)
  if (pending) return pending
  const job = (async () => {
    try {
      const now = new Date()
      await fs.utimes(out, now, now)
      return out
    } catch {
      /* pas encore en cache */
    }
    await fs.mkdir(cacheDir, { recursive: true })
    const tmp = out + '.part'
    const dsd = /\.(dsf|dff)$/i.test(p) ? ['-ar', '88200'] : []
    await new Promise<void>((resolve, reject) =>
      execFile(
        ffmpegPath(),
        ['-nostdin', '-v', 'error', '-y', '-i', p, '-map', '0:a:0', '-map_metadata', '-1', ...dsd,
          '-c:a', 'flac', '-compression_level', '1', '-f', 'flac', tmp],
        { windowsHide: true },
        (err) => (err ? reject(err) : resolve())
      )
    )
    await fs.rename(tmp, out)
    return out
  })()
  running.set(key, job)
  try {
    return await job
  } finally {
    running.delete(key)
  }
}

/** Supprime les conversions les plus anciennes au-delà de 2 Go. */
export async function pruneCache(cacheDir: string): Promise<void> {
  const names = await fs.readdir(cacheDir).catch(() => [] as string[])
  const files = await Promise.all(
    names.map(async (n) => {
      const f = path.join(cacheDir, n)
      const s = await fs.stat(f)
      return { f, size: s.size, t: s.mtimeMs }
    })
  )
  let total = 0
  for (const x of files.sort((a, b) => b.t - a.t)) {
    total += x.size
    if (total > MAX_CACHE || x.f.endsWith('.part')) await fs.rm(x.f, { force: true })
  }
}
