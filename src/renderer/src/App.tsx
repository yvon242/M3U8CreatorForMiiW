import { useCallback, useEffect, useRef, useState } from 'react'
import { setLanguage, tr, type Language } from '../../shared/i18n'
import type { Entry, PlaylistEntry, Settings, TrackMeta, WiimQueue, WiimStatus } from '../../shared/types'
import { formatTime, freeName, invalidName, moveItems } from '../../shared/util'
import { Library, type Source } from './Library'
import { Player, type NowPlaying, type PlayerControl } from './Player'
import { display, PlaylistView, type Item } from './Playlist'
import { SettingsDialog } from './Settings'
import { AskDialog, coverUrl, Icon, type Ask } from './ui'

interface Doc {
  /** Identifie la playlist ouverte, même avant son premier enregistrement. */
  key: number
  path: string | null
  /** Vide tant que la playlist n'a pas été nommée. */
  name: string
  items: Item[]
  past: Item[][]
  dirty: boolean
}
interface Playing {
  doc: number | null
  id: string | null
  path: string
  queue: { id: string | null; path: string }[]
  index: number
  token: number
}

/** Ce qui a été envoyé au WiiM, pour y retrouver le morceau qu'il annonce. */
interface Sent {
  doc: number | null
  queue: { id: string | null; path: string; title: string }[]
  index: number
}

/** Nom donné aux copies, identique dans toutes les langues. */
const COPY_NAME = 'New List'

let counter = 0
const uid = (): string => `t${++counter}`
const blank = (): Doc => ({ key: ++counter, path: null, name: '', items: [], past: [], dirty: false })
const playable = (items: Item[]) => items.filter((i) => i.path && i.status === 'ok').map((i) => ({ id: i.id, path: i.path! }))
const message = (e: unknown): string => (e as Error).message

function applyLanguage(l: Language): void {
  setLanguage(l)
  document.documentElement.lang = l
}

export function App() {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [showSettings, setShowSettings] = useState(false)
  const [version, setVersion] = useState(1)
  const [lists, setLists] = useState<Entry[]>([])
  const [doc, setDoc] = useState<Doc>(blank)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [meta, setMeta] = useState<Record<string, TrackMeta>>({})
  const [now, setNow] = useState<Playing | null>(null)
  const [ask, setAsk] = useState<Ask | null>(null)
  const [toast, setToast] = useState<{ text: string; bad: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [side, setSide] = useState(() => Number(localStorage.getItem('side')) || 360)
  const [output, setOutput] = useState<'pc' | 'wiim'>('pc')
  const [remote, setRemote] = useState<WiimStatus | null>(null)
  const [sent, setSent] = useState<Sent | null>(null)
  const localTime = useRef(0)
  const menu = useRef<HTMLDivElement>(null)
  const docRef = useRef(doc)
  docRef.current = doc
  const docName = doc.name || tr.newPlaylist

  const notify = useCallback((text: string, bad = false) => setToast({ text, bad }), [])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), toast.bad ? 7000 : 3000)
    return () => clearTimeout(t)
  }, [toast])

  const question = (a: Omit<Ask, 'resolve'>) =>
    new Promise<{ id: string; value: string } | null>((resolve) =>
      setAsk({ ...a, resolve: (r) => { setAsk(null); resolve(r) } })
    )

  const reloadLists = async (): Promise<void> => {
    try {
      setLists(await window.api.listPlaylists())
    } catch (e) {
      notify(tr.listsError(message(e)), true)
    }
  }

  useEffect(() => {
    void window.api.getSettings().then((s) => {
      applyLanguage(s.language)
      setSettings(s)
      if (s.musicDir && s.playlistsDir) void reloadLists()
      else setShowSettings(true)
    })
  }, [])

  // L'appareil se renomme dans WiiM Home : on relit son nom au démarrage et au retour sur la fenêtre.
  const wiimHost = settings?.wiim?.host
  useEffect(() => {
    if (!wiimHost) return
    const refresh = (): void => {
      window.api.wiimRefresh().then((w) => {
        if (w) setSettings((s) => (s?.wiim?.host === w.host && s.wiim.name !== w.name ? { ...s, wiim: w } : s))
      }, () => {})
    }
    refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [wiimHost])

  // Balises et durées : chargées par petits lots, pour remplir la liste progressivement.
  const asked = useRef(new Set<string>())
  useEffect(() => {
    const todo = [...new Set(doc.items.flatMap((i) => (i.path && !asked.current.has(i.path) ? [i.path] : [])))]
    if (now && !asked.current.has(now.path)) todo.unshift(now.path)
    todo.forEach((p) => asked.current.add(p))
    void (async () => {
      for (let i = 0; i < todo.length; i += 24) {
        const batch = todo.slice(i, i + 24)
        try {
          const m = await window.api.metadata(batch)
          setMeta((old) => ({ ...old, ...m }))
        } catch {
          batch.forEach((p) => asked.current.delete(p))
        }
      }
    })()
  }, [doc.items, now?.path])

  const edit = (fn: (items: Item[]) => Item[]): void =>
    setDoc((d) => ({ ...d, items: fn(d.items), past: [...d.past.slice(-49), d.items], dirty: true }))
  const undo = (): void =>
    setDoc((d) => (d.past.length ? { ...d, items: d.past.at(-1)!, past: d.past.slice(0, -1), dirty: true } : d))

  const addSource = async (s: Source, index?: number): Promise<void> => {
    const key = docRef.current.key
    setBusy(true)
    try {
      const paths = s.kind === 'file' ? [s.path] : (await window.api.collectTracks(s.path)).map((e) => e.path)
      if (!paths.length) return notify(tr.noTracksInFolder)
      if (docRef.current.key !== key) return // playlist changée pendant le parcours
      const added = paths.map((path): Item => ({ id: uid(), path, raw: null, title: '', duration: null, extra: [], status: 'ok' }))
      edit((items) => {
        const at = Math.min(index ?? items.length, items.length)
        return [...items.slice(0, at), ...added, ...items.slice(at)]
      })
      notify(tr.added(added.length))
    } catch (e) {
      notify(message(e), true)
    } finally {
      setBusy(false)
    }
  }
  const remove = (ids: Set<string>): void => {
    edit((items) => items.filter((i) => !ids.has(i.id)))
    setSelected(new Set())
  }

  const save = async (): Promise<boolean> => {
    const d = docRef.current
    let name = d.name
    if (!d.path) {
      const r = await question({
        title: tr.saveTitle, input: d.name || tr.newPlaylist, validate: invalidName,
        actions: [{ id: 'ok', label: tr.save, kind: 'primary' }]
      })
      if (!r) return false
      name = r.value
    }
    setBusy(true)
    try {
      // Durées encore inconnues : on les lit avant d'écrire.
      const unknown = [...new Set(d.items.flatMap((i) => (i.path && !meta[i.path] ? [i.path] : [])))]
      const all = unknown.length ? { ...meta, ...(await window.api.metadata(unknown)) } : meta
      const entries = d.items.map((i): PlaylistEntry => {
        const { id: _id, ...rest } = i
        if (!i.path) return rest
        const v = display(i, all)
        return { ...rest, title: v.artist ? `${v.artist} - ${v.title}` : v.title, duration: v.duration }
      })
      const e = await window.api.savePlaylist(d.path, name, entries)
      setMeta(all)
      setDoc((x) => (x.key === d.key ? { ...x, path: e.path, name: e.name, dirty: x.items !== d.items } : x))
      notify(tr.saved(e.name))
      void reloadLists()
      return true
    } catch (e) {
      notify(message(e), true)
      return false
    } finally {
      setBusy(false)
    }
  }

  /** Vrai si l'on peut quitter la playlist en cours sans perdre de travail. */
  const guard = async (): Promise<boolean> => {
    if (!docRef.current.dirty) return true
    const r = await question({
      title: tr.unsavedTitle,
      text: tr.unsavedText(docRef.current.name || tr.newPlaylist),
      actions: [{ id: 'save', label: tr.save, kind: 'primary' }, { id: 'drop', label: tr.dontSave, kind: 'danger' }]
    })
    return r?.id === 'drop' || (r?.id === 'save' && (await save()))
  }

  const show = (d: Doc): void => {
    setDoc(d)
    setSelected(new Set())
  }
  const open = async (e: Entry): Promise<void> => {
    menu.current?.hidePopover()
    if (e.path === doc.path || !(await guard())) return
    setBusy(true)
    try {
      const entries = await window.api.loadPlaylist(e.path)
      show({ key: ++counter, path: e.path, name: e.name, items: entries.map((x) => ({ ...x, id: uid() })), past: [], dirty: false })
      const lost = entries.filter((x) => x.status === 'missing').length
      if (lost) notify(tr.missing(lost), true)
    } catch (err) {
      notify(message(err), true)
    } finally {
      setBusy(false)
    }
  }
  const create = async (): Promise<void> => {
    menu.current?.hidePopover()
    if (await guard()) show(blank())
  }
  const importQueue = async (): Promise<void> => {
    if (!settings?.wiim) return setShowSettings(true)
    setBusy(true)
    let queue: WiimQueue
    try {
      queue = await window.api.wiimQueue()
    } catch (e) {
      return notify(message(e), true)
    } finally {
      setBusy(false)
    }
    if (!(await guard())) return
    show({
      key: ++counter, path: null, name: queue.name || tr.importedName, past: [], dirty: true,
      items: queue.tracks.map((t): Item => ({ id: uid(), path: t.path, raw: null, title: t.title, duration: null, extra: [], status: 'ok' }))
    })
    const n = queue.tracks.length
    notify(queue.skipped ? tr.importedSome(n, queue.skipped) : tr.imported(n), queue.skipped > 0)
  }
  const duplicate = async (): Promise<void> => {
    const { items } = docRef.current // la copie reprend ce qui est affiché, modifications comprises
    if (!(await guard())) return
    const name = freeName(COPY_NAME, [...lists.map((l) => l.name), docRef.current.name])
    notify(tr.duplicated(docRef.current.name || tr.newPlaylist, name))
    show({ key: ++counter, path: null, name, items: items.map((i) => ({ ...i, id: uid() })), past: [], dirty: true })
  }
  const rename = async (): Promise<void> => {
    const r = await question({
      title: tr.renameTitle, input: docName, validate: invalidName,
      actions: [{ id: 'ok', label: tr.rename, kind: 'primary' }]
    })
    if (!r) return
    try {
      const e = doc.path ? await window.api.renamePlaylist(doc.path, r.value) : { path: null, name: r.value }
      setDoc((d) => ({ ...d, ...e }))
      void reloadLists()
    } catch (e) {
      notify(message(e), true)
    }
  }
  const destroy = async (): Promise<void> => {
    if (!doc.path) return
    const r = await question({
      title: tr.deleteTitle(doc.name),
      text: tr.deleteText,
      actions: [{ id: 'ok', label: tr.remove, kind: 'danger' }]
    })
    if (!r) return
    try {
      await window.api.deletePlaylist(doc.path)
      show(blank())
      void reloadLists()
    } catch (e) {
      notify(message(e), true)
    }
  }

  // Lecture
  const poll = useCallback(() => window.api.wiimStatus().then(setRemote, () => setRemote(null)), [])
  useEffect(() => {
    if (output !== 'wiim') return
    let timer: ReturnType<typeof setTimeout>
    let live = true
    const loop = (): void => {
      void poll().then(() => {
        if (live) timer = setTimeout(loop, 1000)
      })
    }
    loop()
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [output, poll])

  const send = async (name: string, docKey: number | null, queue: { id: string | null; path: string }[], index: number, position = 0): Promise<void> => {
    const target = settings?.wiim?.name
    if (!target) return setShowSettings(true)
    if (!queue.length) return notify(tr.nothingToSend, true)
    setBusy(true)
    try {
      const unknown = [...new Set(queue.flatMap((q) => (meta[q.path] ? [] : [q.path])))]
      const all = unknown.length ? { ...meta, ...(await window.api.metadata(unknown)) } : meta
      setMeta(all)
      const tracks = queue.map((q) => {
        const m = all[q.path]
        return { path: q.path, title: m?.title ?? q.path.split(/[\\/]/).pop()!, artist: m?.artist ?? '', album: m?.album ?? '' }
      })
      setOutput('wiim')
      setSent({ doc: docKey, queue: queue.map((q, i) => ({ ...q, title: tracks[i]!.title })), index })
      notify(tr.sending(target))
      await window.api.wiimPlay(name, tracks, index, position)
      notify(tr.sent(queue.length, target))
      void poll()
    } catch (e) {
      notify(message(e), true)
    } finally {
      setBusy(false)
    }
  }
  const control: PlayerControl = (c, value) =>
    void window.api.wiimCommand(c, value).then(() => setTimeout(() => void poll(), 300), (e) => notify(message(e), true))

  // Le WiiM n'indique que le titre : on le cherche à partir du dernier morceau reconnu.
  let heard = -1
  if (sent && remote?.title) {
    for (let i = 0; i < sent.queue.length && heard < 0; i++) {
      const at = (sent.index + i) % sent.queue.length
      if (sent.queue[at]!.title === remote.title) heard = at
    }
  }
  useEffect(() => {
    if (heard >= 0) setSent((s) => (s && s.index !== heard ? { ...s, index: heard } : s))
  }, [heard])

  const playItem = (id: string): void => {
    const queue = playable(doc.items)
    const index = queue.findIndex((q) => q.id === id)
    if (index < 0) return notify(tr.cannotPlayHere, true)
    if (output === 'wiim') return void send(docName, doc.key, queue, index)
    setNow({ doc: doc.key, id, path: queue[index]!.path, queue, index, token: ++counter })
  }
  const playFile = (path: string, siblings: string[]): void => {
    const name = path.split(/[\\/]/).at(-2) || 'M3U8 Creator for WiiM'
    if (output === 'wiim') return void send(name, null, siblings.map((p) => ({ id: null, path: p })), siblings.indexOf(path))
    setNow({ doc: null, id: null, path, queue: siblings.map((p) => ({ id: null, path: p })), index: siblings.indexOf(path), token: ++counter })
  }
  const step = (by: number): void =>
    setNow((n) => {
      const t = n?.queue[n.index + by]
      return n && t ? { ...n, ...t, index: n.index + by, token: ++counter } : n
    })
  // La file suit les modifications tant que la playlist écoutée reste ouverte.
  useEffect(() => {
    setNow((n) => {
      if (!n || n.doc !== doc.key) return n
      const queue = playable(doc.items)
      const index = queue.findIndex((q) => q.id === n.id)
      if (index >= 0) return { ...n, queue, index }
      // Morceau en cours retiré : on enchaînera avec celui qui le suivait.
      const following = n.queue.slice(n.index + 1).find((f) => queue.some((q) => q.id === f.id))
      const at = following ? queue.findIndex((q) => q.id === following.id) : queue.length
      return { ...n, queue: [...queue.slice(0, at), { id: n.id, path: n.path }, ...queue.slice(at)], index: at }
    })
  }, [doc.items, doc.key])

  useEffect(() => window.api.setDirty(doc.dirty), [doc.dirty])
  const actions = { save, undo, guard, dialog: !!ask || showSettings }
  const latest = useRef(actions)
  latest.current = actions
  useEffect(() => {
    const off = window.api.onCloseRequest(() => {
      if (!latest.current.dialog) void latest.current.guard().then((ok) => ok && window.api.closeNow())
    })
    const key = (e: KeyboardEvent): void => {
      if (!(e.ctrlKey || e.metaKey) || latest.current.dialog) return
      const k = e.key.toLowerCase()
      if (k === 's') void latest.current.save()
      else if (k === 'z' && !(e.target as HTMLElement).closest('input')) latest.current.undo()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => {
      off()
      window.removeEventListener('keydown', key)
    }
  }, [])

  if (!settings) return null
  const nm = now ? meta[now.path] : undefined
  const playing: NowPlaying | null = now && {
    path: now.path, token: now.token, artist: nm?.artist ?? '', duration: nm?.duration ?? null,
    title: nm?.title ?? now.path.split(/[\\/]/).pop()!
  }
  const onWiim = output === 'wiim'
  const item = onWiim ? (heard >= 0 ? sent!.queue[heard]! : null) : now
  const shownPath = item?.path ?? null
  const shownDoc = onWiim ? sent?.doc : now?.doc
  const total = doc.items.reduce((t, i) => t + (display(i, meta).duration ?? 0), 0)
  const count = doc.items.length

  return (
    <div className="app" style={{ gridTemplateColumns: `${side}px 8px minmax(0, 1fr)` }}>
      <Backdrop src={shownPath ? coverUrl(shownPath, 160, version) : null} />
      <header className="titlebar">M3U8 Creator for WiiM</header>

      <aside className="glass panel" aria-label={tr.library}>
        <div className="panel-head">
          <h1>{tr.library}</h1>
          <button className="icon-btn" aria-label={tr.refresh} title={tr.rereadNas} onClick={async () => {
            await window.api.refresh()
            setVersion((v) => v + 1)
            void reloadLists()
          }}><Icon name="refresh" /></button>
          <button className="icon-btn" aria-label={tr.settings} title={tr.settings} onClick={() => setShowSettings(true)}><Icon name="settings" /></button>
        </div>
        {settings.musicDir && (
          <Library root={settings.musicDir} version={version} playing={shownPath} onAdd={(s) => void addSource(s)} onPlay={playFile} />
        )}
      </aside>

      <div className="splitter" role="separator" aria-orientation="vertical"
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (e.buttons) setSide(Math.max(260, Math.min(e.clientX - 12, window.innerWidth - 480)))
        }}
        onPointerUp={() => localStorage.setItem('side', String(side))} />

      <main className="glass panel" aria-busy={busy}>
        <div className="panel-head list-head">
          <div className="list-title">
            <button className="picker" popoverTarget="lists" title={tr.changePlaylist}>
              <span>{docName}</span><Icon name="down" />
            </button>
            <p>
              {tr.trackCount(count)}{total > 0 && ` · ${formatTime(total)}`}
              {doc.dirty && <em> · {tr.unsaved}</em>}
            </p>
          </div>
          <button className="icon-btn" aria-label={tr.importQueue} title={tr.importQueue} disabled={busy} onClick={() => void importQueue()}><Icon name="download" /></button>
          <button className="icon-btn" aria-label={tr.undoLast} title={tr.undoHint} disabled={!doc.past.length} onClick={undo}><Icon name="undo" /></button>
          <button className="icon-btn" aria-label={tr.rename} title={tr.rename} onClick={() => void rename()}><Icon name="pencil" /></button>
          <button className="icon-btn" aria-label={tr.duplicate} title={tr.duplicate} disabled={busy || !count} onClick={() => void duplicate()}><Icon name="copy" /></button>
          <button className="icon-btn" aria-label={tr.deletePlaylist} title={tr.remove} disabled={!doc.path} onClick={() => void destroy()}><Icon name="trash" /></button>
          <button className="btn primary" title="Ctrl+S" disabled={busy || (!doc.dirty && !!doc.path)} onClick={() => void save()}>{tr.save}</button>
        </div>
        <div id="lists" popover="auto" ref={menu} className="menu">
          <button onClick={() => void create()}><Icon name="plus" />{tr.newPlaylist}</button>
          <div className="scroll">
            {lists.map((l) => (
              <button key={l.path} className={l.path === doc.path ? 'current' : ''} onClick={() => void open(l)}><Icon name="note" />{l.name}</button>
            ))}
            {!lists.length && <p className="hint">{tr.noPlaylists}</p>}
          </div>
        </div>
        <PlaylistView key={doc.key} items={doc.items} meta={meta} version={version} selected={selected} onSelect={setSelected}
          playingId={item && shownDoc === doc.key ? item.id : null} onPlay={playItem} onRemove={remove}
          onMove={(ids, i) => edit((items) => moveItems(items, ids, i))} onDropSource={(s, i) => void addSource(s, i)} />
      </main>

      <Player now={playing} version={version} hasNext={!!now && now.index + 1 < now.queue.length}
        onNext={() => step(1)} onPrev={() => step(-1)} onError={(m) => notify(m, true)}
        output={output} remote={remote} remotePath={onWiim ? shownPath : null} wiimName={settings.wiim?.name ?? null}
        busy={busy} listName={docName} canSendList={playable(doc.items).length > 0} localTime={localTime} control={control}
        onOutput={(o) => (o === 'wiim' && !settings.wiim ? setShowSettings(true) : setOutput(o))}
        onSendTrack={() => now && void send(playing!.title, now.doc, [{ id: now.id, path: now.path }], 0, localTime.current)}
        onSendList={() => void send(docName, doc.key, playable(doc.items), 0)}
        onStart={() => {
          const first = playable(doc.items)[0]
          if (first) playItem(first.id)
        }} />

      {toast && <div className={'toast' + (toast.bad ? ' bad' : '')} role={toast.bad ? 'alert' : 'status'}>{toast.text}</div>}
      {ask && <AskDialog key={ask.title} ask={ask} />}
      {showSettings && (
        <SettingsDialog initial={settings} language={settings.language}
          onLanguage={(l) => {
            applyLanguage(l)
            setSettings((x) => x && { ...x, language: l })
            window.api.setLanguage(l).catch((e) => notify(message(e), true))
          }}
          onClose={settings.musicDir && settings.playlistsDir ? () => setShowSettings(false) : undefined}
          onSave={async (s, password) => {
            const next = await window.api.setSettings(s, password)
            setSettings(next)
            if (!next.wiim) setOutput('pc')
            setVersion((v) => v + 1)
            setShowSettings(false)
            void reloadLists()
          }} />
      )}
    </div>
  )
}

/** Fond teinté par la pochette en cours, avec fondu enchaîné. */
function Backdrop({ src }: { src: string | null }) {
  const [shown, setShown] = useState<string | null>(null)
  useEffect(() => {
    if (!src) return
    const img = new Image()
    img.onload = () => setShown(src)
    img.onerror = () => setShown(null)
    img.src = src
    return () => {
      img.onload = img.onerror = null
    }
  }, [src])
  return <div className="backdrop" aria-hidden="true">{shown && <img key={shown} src={shown} alt="" />}</div>
}
