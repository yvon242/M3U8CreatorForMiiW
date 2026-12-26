import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { PlaylistEntry } from '../src/shared/types'
import { isInside } from '../src/main/fsutil'
import * as library from '../src/main/library'
import { decode, parse, serialize, toPlaylistPath } from '../src/main/m3u'
import * as playlists from '../src/main/playlists'
import { formatTime, freeName, invalidName, moveItems } from '../src/shared/util'

let root = ''
let music = ''
let lists = ''
const track = (...p: string[]): string => path.join(music, ...p)
const item = (p: string, title = 'T', duration: number | null = 10): PlaylistEntry => ({
  path: p, raw: null, title, duration, extra: [], status: 'ok'
})

beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'm3u-'))
  music = path.join(root, 'Musique')
  lists = path.join(root, 'Playlists')
  await fs.mkdir(track('Été', 'Disque 2'), { recursive: true })
  await fs.mkdir(track('Été', '@eaDir'), { recursive: true })
  await fs.mkdir(lists)
  for (const f of ['10 fin.flac', '2 Œuvre à Noël.flac', 'folder.jpg', 'Cover.PNG', 'notes.txt']) await fs.writeFile(track('Été', f), 'x')
  await fs.writeFile(track('Été', 'Disque 2', '1.mp3'), 'x')
  await fs.writeFile(track('Été', '@eaDir', 'x.mp3'), 'x')
})
afterAll(() => fs.rm(root, { recursive: true, force: true }))

describe('format M3U8', () => {
  it('écrit des chemins relatifs avec des /', () => {
    expect(serialize([item(track('Été', '2 Œuvre à Noël.flac'), 'A\nB', 61.6)], lists, 'relative')).toBe(
      '#EXTM3U\n#EXTINF:62,A B\n../Musique/Été/2 Œuvre à Noël.flac\n'
    )
  })
  it('écrit des chemins complets sur demande', () => {
    expect(toPlaylistPath(track('a.mp3'), lists, 'absolute')).toBe(track('a.mp3'))
  })
  it('protège un nom commençant par #', () => {
    expect(toPlaylistPath(track('#1.mp3'), music, 'relative')).toBe('./#1.mp3')
  })
  it('lit BOM, CRLF, séparateurs Windows et directives inconnues', () => {
    const [a, b] = parse('\uFEFF#EXTM3U\r\n#EXTALB:X\r\n#EXTINF:12,Moi, toi\r\n..\\Musique\\a.mp3\r\nhttp://radio/x\r\n', lists, music)
    expect(a).toMatchObject({ path: track('a.mp3'), title: 'Moi, toi', duration: 12, extra: ['#EXTALB:X'] })
    expect(b).toMatchObject({ path: null, raw: 'http://radio/x', extra: [] })
  })
  it('décode un ancien fichier Windows-1252', () => {
    expect(decode(Uint8Array.from([0xe9, 0x74, 0xe9]))).toBe('été')
  })
  it("n'ouvre rien hors de la bibliothèque", () => {
    const [a, b] = parse('../../secret.mp3\n//autre-serveur/x/y.mp3', lists, music)
    expect([a!.path, b!.path]).toEqual([null, null])
    expect(isInside(music, music + '2')).toBe(false)
    expect(isInside(music, track('..titre.mp3'))).toBe(true)
  })
})

describe('fichiers de playlist', () => {
  it('aller-retour, entrées introuvables conservées, aucun reste temporaire', async () => {
    const saved = await playlists.save(null, lists, 'Soirée', [
      item(track('Été', '10 fin.flac')),
      { path: null, raw: 'Z:\\perdu.mp3', title: 'Perdu', duration: null, extra: [], status: 'missing' }
    ], 'relative')
    const back = await playlists.load(saved.path, music)
    expect(back.map((e) => e.status)).toEqual(['ok', 'missing'])
    await playlists.save(saved.path, lists, '', back, 'relative')
    expect(await fs.readFile(saved.path, 'utf8')).toContain('\nZ:\\perdu.mp3\n')
    expect(await fs.readdir(lists)).toEqual(['Soirée.m3u8'])
  })
  it('refuse un doublon et renomme', async () => {
    await playlists.save(null, lists, 'A', [], 'relative')
    await expect(playlists.save(null, lists, 'A', [], 'relative')).rejects.toMatchObject({ code: 'EEXIST' })
    const b = await playlists.rename(path.join(lists, 'A.m3u8'), 'B')
    await expect(playlists.rename(b.path, 'Soirée')).rejects.toMatchObject({ code: 'EEXIST' })
    expect((await playlists.list(lists)).map((p) => p.name)).toEqual(['B', 'Soirée'])
  })
})

describe('bibliothèque', () => {
  it('trie naturellement et ignore les dossiers système', async () => {
    const l = await library.listDir(track('Été'))
    expect(l.files.map((f) => f.name)).toEqual(['2 Œuvre à Noël.flac', '10 fin.flac'])
    expect(l.dirs.map((d) => d.name)).toEqual(['Disque 2'])
    expect((await library.collect(track('Été'))).length).toBe(3)
  })
  it('préfère cover.* à folder.*', async () => {
    expect(await library.findCover(track('Été'))).toBe(track('Été', 'Cover.PNG'))
    expect(await library.findCover(track('Été', 'Disque 2'))).toBeNull()
  })
  it('cherche sans tenir compte des accents', async () => {
    expect((await library.search(music, 'ete noel')).map((e) => e.name)).toEqual(['2 Œuvre à Noël.flac'])
  })
})

it('utilitaires', () => {
  const l = ['a', 'b', 'c', 'd'].map((id) => ({ id }))
  const ids = (x: { id: string }[]): string => x.map((i) => i.id).join('')
  expect(ids(moveItems(l, new Set(['a']), 3))).toBe('bcad')
  expect(ids(moveItems(l, new Set(['b', 'd']), 0))).toBe('bdac')
  expect([formatTime(59.7), formatTime(3661), formatTime(null)]).toEqual(['1:00', '1:01:01', '–:––'])
  expect(freeName('New List', ['Jazz'])).toBe('New List')
  expect(freeName('New List', ['new list', 'New List 2'])).toBe('New List 3')
  expect(invalidName('a/b')).toBeTruthy()
  expect(invalidName('Été 2026')).toBeNull()
})
