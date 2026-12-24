import fs from 'node:fs/promises'
import path from 'node:path'
import type { Entry, Listing } from '../shared/types'
import { fold } from '../shared/util'
import { AUDIO, byName, isHidden, limiter } from './fsutil'

const COVER = /^(cover|folder)\.(jpe?g|png|webp|gif|bmp)$/i
const limit = limiter(12)
const covers = new Map<string, Promise<string | null>>()
let index: { root: string; files: Promise<{ entry: Entry; key: string }[]> } | null = null

export function clearCaches(): void {
  covers.clear()
  index = null
}

export async function listDir(dir: string): Promise<Listing> {
  const items = await limit(() => fs.readdir(dir, { withFileTypes: true }))
  const dirs: Entry[] = []
  const files: Entry[] = []
  for (const i of items) {
    if (isHidden(i.name)) continue
    const e = { name: i.name, path: path.join(dir, i.name) }
    if (i.isDirectory()) dirs.push(e)
    else if (i.isFile() && AUDIO.test(i.name)) files.push(e)
  }
  return { dirs: dirs.sort(byName), files: files.sort(byName) }
}

/** Tous les morceaux d'un dossier et de ses sous-dossiers, dans l'ordre d'affichage. */
export async function collect(dir: string, tolerant = false): Promise<Entry[]> {
  let l: Listing
  try {
    l = await listDir(dir)
  } catch (e) {
    if (tolerant) return []
    throw e
  }
  const nested = await Promise.all(l.dirs.map((d) => collect(d.path, true)))
  return [...l.files, ...nested.flat()]
}

export async function search(root: string, query: string): Promise<Entry[]> {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  if (index?.root !== root) {
    const files = collect(root).then((all) =>
      all.map((entry) => ({ entry, key: fold(path.relative(root, entry.path)) }))
    )
    const mine = { root, files }
    index = mine
    files.catch(() => {
      if (index === mine) index = null
    })
  }
  const out: Entry[] = []
  for (const { entry, key } of await index!.files) {
    if (words.every((w) => key.includes(w)) && out.push(entry) >= 300) break
  }
  return out
}

/** cover.* ou folder.* à la racine du dossier ; cover.* est prioritaire. */
export function findCover(dir: string): Promise<string | null> {
  let p = covers.get(dir)
  if (!p) {
    p = limit(() => fs.readdir(dir)).then((names) => {
      const hits = names.filter((n) => COVER.test(n)).sort()
      const best = hits.find((n) => /^cover/i.test(n)) ?? hits[0]
      return best ? path.join(dir, best) : null
    })
    covers.set(dir, p)
    p.catch(() => covers.delete(dir))
  }
  return p
}
