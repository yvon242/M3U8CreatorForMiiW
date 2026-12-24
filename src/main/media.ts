import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import { nativeImage } from 'electron'
import { AUDIO, isInside } from './fsutil'
import { findCover } from './library'
import { embeddedCover } from './metadata'
import { needsTranscode, toFlac } from './transcode'

const MIME: Record<string, string> = {
  '.mp3': 'audio/mpeg', '.flac': 'audio/flac', '.m4a': 'audio/mp4', '.aac': 'audio/aac',
  '.ogg': 'audio/ogg', '.oga': 'audio/ogg', '.opus': 'audio/ogg', '.wav': 'audio/wav'
}
const none = (status: number): Response => new Response(null, { status })
const noCover = new Set<string>()
export const clearCoverMisses = (): void => noCover.clear()

export interface MediaOptions {
  musicDir: () => string
  thumbDir: string
  audioDir: string
}

/** media://audio/?p=<fichier> et media://cover/?p=<dossier ou fichier>&s=<taille> */
export function mediaHandler(o: MediaOptions): (req: Request) => Promise<Response> {
  return async (req) => {
    const url = new URL(req.url)
    const p = url.searchParams.get('p') ?? ''
    if (!path.isAbsolute(p) || !isInside(o.musicDir(), path.normalize(p))) return none(403)
    try {
      if (url.host === 'audio') return await audio(p, req, o.audioDir)
      if (url.host === 'cover') return await cover(p, Number(url.searchParams.get('s')) || 96, o)
      return none(404)
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') console.error('media', url.host, e)
      return none(404)
    }
  }
}

async function audio(p: string, req: Request, audioDir: string): Promise<Response> {
  if (!AUDIO.test(p)) return none(403)
  const file = (await needsTranscode(p)) ? await toFlac(p, audioDir) : p
  const { size } = await fs.stat(file)
  const headers: Record<string, string> = {
    'Content-Type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
    'Accept-Ranges': 'bytes'
  }
  let start = 0
  let end = size - 1
  let status = 200
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') ?? '')
  if (range && (range[1] || range[2])) {
    if (range[1]) {
      start = Number(range[1])
      if (range[2]) end = Math.min(Number(range[2]), size - 1)
    } else start = Math.max(0, size - Number(range[2]))
    if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
    status = 206
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`
  }
  headers['Content-Length'] = String(end - start + 1)
  const stream = createReadStream(file, { start, end, highWaterMark: 256 * 1024 })
  return new Response(Readable.toWeb(stream) as unknown as ReadableStream, { status, headers })
}

async function cover(p: string, size: number, o: MediaOptions): Promise<Response> {
  if (noCover.has(p)) return none(404)
  const isTrack = AUDIO.test(p) && (await fs.stat(p)).isFile()
  const image = await findCover(isTrack ? path.dirname(p) : p)
  const source = image ?? (isTrack ? p : null)
  if (!source) return none(404)

  const s = await fs.stat(source)
  const key = createHash('sha1').update(`${source}|${s.mtimeMs}|${s.size}|${size}`).digest('hex')
  const thumb = path.join(o.thumbDir, key + '.jpg')
  const cached = await fs.readFile(thumb).catch(() => null)
  if (cached) return picture(cached, 'image/jpeg')

  const data = image ? await fs.readFile(image) : await embeddedCover(p)
  if (!data) {
    noCover.add(p)
    return none(404)
  }
  let img = nativeImage.createFromBuffer(Buffer.from(data))
  if (img.isEmpty()) return picture(data) // WebP, GIF… : Chromium l'affichera tel quel
  const { width, height } = img.getSize()
  if (Math.min(width, height) > size) img = img.resize(width < height ? { width: size } : { height: size })
  const jpeg = img.toJPEG(86)
  await fs.mkdir(o.thumbDir, { recursive: true })
  await fs.writeFile(thumb, jpeg).catch(() => {})
  return picture(jpeg, 'image/jpeg')
}

function picture(data: Uint8Array, type?: string): Response {
  return new Response(data as unknown as BodyInit, { headers: type ? { 'Content-Type': type } : {} })
}
