import dgram from 'node:dgram'
import dns from 'node:dns/promises'
import fs from 'node:fs/promises'
import { realpath } from 'node:fs'
import https from 'node:https'
import os from 'node:os'
import path from 'node:path'
import type { WiimCommand, WiimDevice, WiimStatus, WiimTrack } from '../shared/types'

const QUEUE = 'urn:schemas-wiimu-com:service:PlayQueue:1'
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

export interface NasAccount {
  user: string
  password: string
}

/** Seules les adresses du réseau local sont acceptées : la file contient l'identifiant du NAS. */
export function isLanHost(h: string): boolean {
  const p = h.split('.').map(Number)
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(h) || p.some((n) => n > 255)) return false
  const [a, b] = p as [number, number]
  return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254)
}

function api(host: string, command: string): Promise<string> {
  return new Promise((resolve, reject) => {
    // Le WiiM présente un certificat auto-signé.
    const req = https.get(
      { host, path: '/httpapi.asp?command=' + command, rejectUnauthorized: false, timeout: 4000 },
      (res) => {
        let body = ''
        res.setEncoding('utf8')
        res.on('data', (d: string) => (body += d))
        res.on('end', () => (res.statusCode === 200 ? resolve(body) : reject(new Error('Le WiiM a refusé la commande.'))))
        res.on('error', reject)
      }
    )
    req.on('timeout', () => req.destroy(new Error()))
    req.on('error', () => reject(new Error('Le WiiM ne répond pas. Vérifiez qu’il est allumé et sur le même réseau.')))
  })
}

export async function probe(host: string): Promise<WiimDevice> {
  if (!isLanHost(host)) throw new Error('Indiquez l’adresse IP locale du WiiM, par ex. 192.168.1.50.')
  let xml: string
  try {
    xml = await (await fetch(`http://${host}:49152/description.xml`, { signal: AbortSignal.timeout(4000) })).text()
  } catch {
    throw new Error('Aucun WiiM ne répond à cette adresse.')
  }
  if (!xml.includes(QUEUE)) throw new Error('Cet appareil n’est pas un WiiM compatible.')
  const name = /<friendlyName>([^<]*)/.exec(xml)?.[1] ?? ''
  return { host, name: unescapeXml(name) || 'WiiM' }
}

export async function discover(): Promise<WiimDevice[]> {
  const hosts = new Set<string>()
  const message = Buffer.from(
    ['M-SEARCH * HTTP/1.1', 'HOST: 239.255.255.250:1900', 'MAN: "ssdp:discover"', 'MX: 2',
      'ST: urn:schemas-upnp-org:device:MediaRenderer:1', '', ''].join('\r\n')
  )
  const sockets = Object.values(os.networkInterfaces()).flat().filter((i) => i?.family === 'IPv4' && !i.internal).map((i) => {
    const s = dgram.createSocket('udp4')
    s.on('error', () => {})
    s.on('message', (_m, from) => hosts.add(from.address))
    s.bind(0, i!.address, () => {
      for (const delay of [0, 600, 1200]) setTimeout(() => s.send(message, 1900, '239.255.255.250', () => {}), delay)
    })
    return s
  })
  await sleep(3500)
  for (const s of sockets) s.close()
  const found = await Promise.all([...hosts].map((h) => probe(h).catch(() => null)))
  return found.filter((d) => d !== null)
}

const fromHex = (s: unknown): string => {
  const t = Buffer.from(String(s ?? ''), 'hex').toString('utf8')
  return /^unknown$/i.test(t) ? '' : t
}

export function parseStatus(json: string): WiimStatus {
  const s = JSON.parse(json) as Record<string, string>
  return {
    state: s.status === 'play' ? 'play' : s.status === 'pause' ? 'pause' : s.status === 'loading' ? 'loading' : 'stop',
    position: Number(s.curpos) / 1000 || 0,
    duration: Number(s.totlen) / 1000 || null,
    volume: Number(s.vol) || 0,
    muted: s.mute === '1',
    title: fromHex(s.Title),
    artist: fromHex(s.Artist)
  }
}

export const status = async (host: string): Promise<WiimStatus> => parseStatus(await api(host, 'getPlayerStatus'))

export async function command(host: string, c: WiimCommand, value = 0): Promise<void> {
  const n = Math.max(0, Math.round(Number(value) || 0))
  const commands: Record<WiimCommand, string> = {
    pause: 'pause', resume: 'resume', next: 'next', prev: 'prev',
    seek: `seek:${n}`, volume: `vol:${Math.min(100, n)}`, mute: `mute:${n ? 1 : 0}`
  }
  if (!Object.hasOwn(commands, c)) throw new Error('Commande inconnue.')
  await api(host, 'setPlayerCmd:' + commands[c])
}

/** Retrouve le partage \\serveur\partage\… derrière un lecteur réseau ou un montage. */
export async function shareOf(dir: string): Promise<{ server: string; path: string }> {
  let p = dir
  if (process.platform === 'win32') {
    if (!p.startsWith('\\\\')) p = await new Promise<string>((ok, ko) => realpath.native(dir, (e, r) => (e ? ko(e) : ok(r))))
    p = p.replace(/^\\\\\?\\UNC\\/i, '\\\\')
    const m = /^\\\\([^\\]+)\\(.+?)\\*$/.exec(p)
    if (m) return { server: m[1]!, path: m[2]!.replace(/\\/g, '/') }
  } else {
    const found = shareFromMounts(dir, await fs.readFile('/proc/mounts', 'utf8').catch(() => ''))
    if (found) return found
  }
  throw new Error('Le dossier de musique n’est pas sur un partage réseau : le WiiM ne peut pas y accéder.')
}

export function shareFromMounts(dir: string, mounts: string): { server: string; path: string } | null {
  const gvfs = /\/gvfs\/smb-share:server=([^,/]+),share=([^,/]+)[^/]*(\/.*)?$/.exec(dir)
  if (gvfs) return { server: gvfs[1]!, path: decodeURIComponent(gvfs[2]!) + (gvfs[3] ?? '') }
  const plain = (s: string): string => s.replace(/\\(\d{3})/g, (_, o: string) => String.fromCharCode(parseInt(o, 8)))
  const hit = mounts.split('\n').map((l) => l.split(' '))
    .filter((f) => /^(cifs|smb3)$/.test(f[2] ?? ''))
    .map((f) => ({ src: plain(f[0]!), at: plain(f[1]!) }))
    .filter((m) => dir === m.at || dir.startsWith(m.at + '/'))
    .sort((a, b) => b.at.length - a.at.length)[0]
  const m = hit && /^\/\/([^/]+)\/(.+?)\/*$/.exec(hit.src)
  return m ? { server: m[1]!, path: m[2]! + dir.slice(hit.at.length) } : null
}

/** Même forme que WiiM Home : identifiants encodés, chemin laissé tel quel. */
export function smbUrl(address: string, share: string, account: NasAccount, relative: string): string {
  const auth = `${encodeURIComponent(account.user)}:${encodeURIComponent(account.password)}`
  return `smb://${auth}@${address}:445/${share}/${relative}`
}

const escapeXml = (s: string): string =>
  s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const unescapeXml = (s: string): string =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')

export function buildQueue(name: string, tracks: (WiimTrack & { url: string })[], index: number): string {
  const items = tracks.map((t, i) => {
    const meta =
      '<?xml version="1.0" encoding="UTF-8"?><DIDL-Lite xmlns:dc="http://purl.org/dc/elements/1.1/" ' +
      'xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/" xmlns:song="www.wiimu.com/song/" ' +
      'xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/"><upnp:class>object.item.audioItem.musicTrack</upnp:class>' +
      '<item id=""><res protocolInfo="http-get:*:audio/mpeg:DLNA.ORG_PN=MP3;DLNA.ORG_OP=01;" duration=""></res>' +
      `<dc:title>${escapeXml(t.title)}</dc:title><upnp:artist>${escapeXml(t.artist)}</upnp:artist>` +
      `<upnp:album>${escapeXml(t.album)}</upnp:album><upnp:albumArtURI></upnp:albumArtURI></item></DIDL-Lite>`
    return `<Track${i + 1}><URL>${escapeXml(t.url)}</URL><Metadata>${escapeXml(meta)}</Metadata><Source>Samba</Source></Track${i + 1}>`
  })
  return (
    `<?xml version="1.0"?><PlayList><ListName>${escapeXml(name)}</ListName><ListInfo><QueueVersion>2.0</QueueVersion>` +
    `<SourceName>Samba</SourceName><PicUrl></PicUrl><TotalNumber>${tracks.length}</TotalNumber>` +
    `<TrackNumber>${tracks.length}</TrackNumber><LastPlayIndex>${index + 1}</LastPlayIndex></ListInfo>` +
    `<Tracks>${items.join('')}</Tracks></PlayList>`
  )
}

async function soap(host: string, action: string, body: string): Promise<void> {
  let res: Response
  try {
    res = await fetch(`http://${host}:49152/upnp/control/PlayQueue1`, {
      method: 'POST',
      signal: AbortSignal.timeout(20000),
      headers: { 'Content-Type': 'text/xml; charset="utf-8"', SOAPACTION: `"${QUEUE}#${action}"` },
      body:
        '<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" ' +
        `s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:${action} xmlns:u="${QUEUE}">${body}` +
        `</u:${action}></s:Body></s:Envelope>`
    })
    await res.text()
  } catch {
    throw new Error('Le WiiM ne répond pas. Vérifiez qu’il est allumé et sur le même réseau.')
  }
  if (!res.ok) throw new Error(`Le WiiM a refusé la liste de lecture (code ${res.status}).`)
}

export async function play(
  host: string, musicDir: string, account: NasAccount, name: string, tracks: WiimTrack[], index: number, position: number
): Promise<void> {
  if (!tracks.length) throw new Error('Aucun morceau à envoyer.')
  if (!account.user || !account.password) throw new Error('Renseignez le compte NAS du WiiM dans les paramètres.')
  const start = Math.min(Math.max(0, Math.trunc(index) || 0), tracks.length - 1)
  const share = await shareOf(musicDir)
  // Adresse IP : le WiiM ne sait pas toujours résoudre le nom du NAS.
  const address = await dns.lookup(share.server, { family: 4 }).then((r) => r.address, () => {
    throw new Error(`Adresse du NAS « ${share.server} » introuvable.`)
  })
  const list = tracks.map((t) => ({
    ...t,
    url: smbUrl(address, share.path, account, path.relative(musicDir, t.path).split(path.sep).join('/'))
  }))
  await soap(host, 'CreateQueue', `<QueueContext>${escapeXml(buildQueue(name, list, start))}</QueueContext>`)
  await soap(host, 'PlayQueueWithIndex', `<QueueName>${escapeXml(name)}</QueueName><Index>${start + 1}</Index>`)

  // Le WiiM répond toujours « OK » : on vérifie que la lecture progresse vraiment.
  let last = -1
  for (let i = 0; i < 24; i++) {
    await sleep(500)
    const s = await status(host).catch(() => null)
    if (s?.state !== 'play') continue
    if (last >= 0 && s.position > last) {
      if (position > 3) await command(host, 'seek', position)
      return
    }
    last = s.position
  }
  throw new Error('Le WiiM n’a pas pu lire le morceau. Vérifiez le compte NAS dans les paramètres.')
}
