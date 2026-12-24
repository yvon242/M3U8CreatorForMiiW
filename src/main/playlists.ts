import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import type { Entry, PathStyle, PlaylistEntry } from '../shared/types'
import { invalidName } from '../shared/util'
import { byName, limiter } from './fsutil'
import { decode, isStream, parse, serialize } from './m3u'

const EXT = /\.m3u8?$/i
export const isPlaylist = (p: string): boolean => EXT.test(p)
const entry = (p: string): Entry => ({ path: p, name: path.basename(p).replace(EXT, '') })

export async function list(dir: string): Promise<Entry[]> {
  const items = await fs.readdir(dir, { withFileTypes: true })
  return items
    .filter((i) => i.isFile() && EXT.test(i.name) && !i.name.startsWith('.'))
    .map((i) => entry(path.join(dir, i.name)))
    .sort(byName)
}

export async function load(file: string, musicDir: string): Promise<PlaylistEntry[]> {
  const parsed = parse(decode(await fs.readFile(file)), path.dirname(file), musicDir)
  const limit = limiter(16)
  return Promise.all(
    parsed.map((e) =>
      limit(async (): Promise<PlaylistEntry> => {
        if (isStream(e.raw)) return { ...e, status: 'stream' }
        const found = e.path && (await fs.stat(e.path).then((s) => s.isFile(), () => false))
        return found ? { ...e, status: 'ok' } : { ...e, path: null, status: 'missing' }
      })
    )
  )
}

async function exists(p: string): Promise<boolean> {
  return fs.access(p).then(() => true, () => false)
}

function target(dir: string, name: string, ext = '.m3u8'): string {
  const bad = invalidName(name)
  if (bad) throw new Error(bad)
  return path.join(dir, name.trim() + ext)
}

export async function save(
  file: string | null,
  dir: string,
  name: string,
  entries: PlaylistEntry[],
  style: PathStyle
): Promise<Entry> {
  const dest = file ?? target(dir, name)
  if (!file && (await exists(dest))) throw Object.assign(new Error(), { code: 'EEXIST' })
  const text = serialize(entries, path.dirname(dest), style)
  // Écriture à côté puis renommage : une coupure ne laisse jamais de playlist tronquée.
  const tmp = path.join(path.dirname(dest), `.${randomUUID()}.tmp`)
  try {
    await fs.writeFile(tmp, text, 'utf8')
    await fs.rename(tmp, dest)
  } catch (e) {
    await fs.rm(tmp, { force: true }).catch(() => {})
    throw e
  }
  return entry(dest)
}

export async function rename(file: string, name: string): Promise<Entry> {
  const dest = target(path.dirname(file), name, path.extname(file))
  if (dest === file) return entry(file)
  const caseOnly = dest.toLowerCase() === file.toLowerCase()
  if (!caseOnly && (await exists(dest))) throw Object.assign(new Error(), { code: 'EEXIST' })
  await fs.rename(file, dest)
  return entry(dest)
}
