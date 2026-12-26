import { describe, expect, it } from 'vitest'
import { clean } from '../src/main/settings'
import { buildQueue, insideShare, isLanHost, parseQueue, parseSmb, parseStatus, shareFromMounts, smbUrl } from '../src/main/wiim'

describe('WiiM', () => {
  it('encode les identifiants et laisse le chemin tel quel', () => {
    expect(smbUrl('192.168.1.2', 'Musique/A', { user: 'wi im', password: 'p@s:s/é' }, 'Été/1 #2 100%.flac')).toBe(
      'smb://wi%20im:p%40s%3As%2F%C3%A9@192.168.1.2:445/Musique/A/Été/1 #2 100%.flac'
    )
  })
  it("échappe titres et adresses, et numérote à partir de 1", () => {
    const x = buildQueue('A & B', [{ path: '', title: 'Rock <&> "Roll"', artist: '', album: '', url: 'smb://h/a & b.flac' }], 0)
    expect(x).toContain('<ListName>A &amp; B</ListName>')
    expect(x).toContain('<Track1><URL>smb://h/a &amp; b.flac</URL>')
    expect(x).toContain('&lt;dc:title&gt;Rock &amp;lt;&amp;amp;&amp;gt;')
    expect(x).toContain('<LastPlayIndex>1</LastPlayIndex>')
  })
  it("lit l'état et les titres en hexadécimal", () => {
    const hex = (s: string): string => Buffer.from(s).toString('hex')
    expect(parseStatus(JSON.stringify({ status: 'play', curpos: '1500', totlen: '0', vol: '15', mute: '0', Title: hex('Été'), Artist: hex('Unknown') })))
      .toEqual({ state: 'play', position: 1.5, duration: null, volume: 15, muted: false, title: 'Été', artist: '' })
  })
  it('refuse une adresse hors du réseau local', () => {
    expect(['192.168.1.5', '10.0.0.1', '172.20.1.1'].every(isLanHost)).toBe(true)
    expect(['8.8.8.8', '172.32.0.1', 'evil.com', '192.168.1.999', '192.168.1.5/x'].some(isLanHost)).toBe(false)
  })
  it('retrouve le partage derrière un montage Linux', () => {
    const mounts = '//NAS/Musique /mnt/nas\\040a cifs rw 0 0\n/dev/sda1 / ext4 rw 0 0\n'
    expect(shareFromMounts('/mnt/nas a/Jazz', mounts)).toEqual({ server: 'NAS', path: 'Musique/Jazz' })
    expect(shareFromMounts('/home/x', mounts)).toBeNull()
    expect(shareFromMounts('/run/user/1000/gvfs/smb-share:server=nas,share=musique/Jazz', '')).toEqual({ server: 'nas', path: 'musique/Jazz' })
  })
  it('relit des réglages de la v1', () => {
    expect(clean({ musicDir: '', playlistsDir: '' })).toMatchObject({ wiim: null, nasUser: '', nasSecret: '' })
  })
  it('relit une file telle que nous l’écrivons', () => {
    const track = { path: '', title: 'Rock <&> "Roll"', artist: "L'Été & Co", album: 'A', url: "smb://u:p%40@h:445/M/a & b's.flac" }
    const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    const page = parseQueue(`<QueueContext>${esc(buildQueue('A & B', [track, track], 0))}</QueueContext>`)
    const { path: _p, ...expected } = track
    expect(page).toEqual({ name: 'A & B', total: 2, tracks: [expected, expected] })
    expect(parseQueue('<x/>').tracks).toEqual([])
  })
  it("extrait le chemin sans l'identifiant", () => {
    expect(parseSmb('smb://admin:s%40x@192.168.1.2:445/Musique/Playlists/../Été/1 @ #2.flac')).toEqual({ host: '192.168.1.2', path: 'Musique/Été/1 @ #2.flac' })
    expect(parseSmb('smb://nas/M/a.flac')).toEqual({ host: 'nas', path: 'M/a.flac' })
    expect(parseSmb('https://service/x.flac')).toBeNull()
    expect(insideShare('musique/A/b.flac', 'Musique')).toBe('A/b.flac')
    expect(insideShare('Musique2/b.flac', 'Musique')).toBeNull()
  })
})
