import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import type { WiimCommand, WiimStatus } from '../../shared/types'
import { formatTime } from '../../shared/util'
import { Cover, Icon } from './ui'

export interface NowPlaying {
  path: string
  title: string
  artist: string
  duration: number | null
  /** Change à chaque demande de lecture, même pour le même fichier. */
  token: number
}
export type PlayerControl = (c: WiimCommand, value?: number) => void
type Output = 'pc' | 'wiim'

export function Player({ now, version, onNext, onPrev, onStart, onError, hasNext, output, remote, remotePath, wiimName, busy, listName,
  canSendList, localTime, control, onOutput, onSendTrack, onSendList }: {
  now: NowPlaying | null
  version: number
  hasNext: boolean
  onNext: () => void
  onPrev: () => void
  onStart: () => void
  onError: (msg: string) => void
  output: Output
  /** État annoncé par le WiiM ; null s'il ne répond pas. */
  remote: WiimStatus | null
  remotePath: string | null
  wiimName: string | null
  busy: boolean
  listName: string
  canSendList: boolean
  /** Position de lecture sur le PC, pour reprendre au même endroit sur le WiiM. */
  localTime: RefObject<number>
  control: PlayerControl
  onOutput: (o: Output) => void
  onSendTrack: () => void
  onSendList: () => void
}) {
  const audio = useRef<HTMLAudioElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const [localPaused, setPaused] = useState(true)
  const [waiting, setWaiting] = useState(false)
  const [time, setTime] = useState(0)
  const [length, setLength] = useState<number | null>(null)
  const [seek, setSeek] = useState<number | null>(null)
  const [localVolume, setVolume] = useState(() => Number(localStorage.getItem('volume') ?? 0.8))
  const [localMuted, setMuted] = useState(false)
  // Volume en cours de réglage sur le WiiM, affiché sans attendre sa réponse.
  const [draft, setDraft] = useState<number | null>(null)
  const draftTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const wiim = output === 'wiim'

  useEffect(() => {
    const a = audio.current!
    if (!now) return
    a.src = `media://audio/?p=${encodeURIComponent(now.path)}`
    setTime(0)
    localTime.current = 0
    setLength(null)
    setSeek(null)
    setWaiting(true)
    a.play().catch(() => {}) // les échecs réels passent par onError
  }, [now?.token])

  useEffect(() => {
    audio.current!.volume = localVolume
    audio.current!.muted = localMuted
    localStorage.setItem('volume', String(localVolume))
  }, [localVolume, localMuted])

  useEffect(() => {
    setSeek(null)
    if (wiim) audio.current!.pause()
  }, [wiim])

  const loaded = wiim ? !!remote && remote.state !== 'stop' : !!now
  const paused = wiim ? remote?.state !== 'play' : localPaused
  const volume = wiim ? (draft ?? (remote?.volume ?? 0) / 100) : localVolume
  const muted = wiim ? !!remote?.muted : localMuted
  const total = (wiim ? remote?.duration : (length ?? now?.duration)) ?? 0
  const pos = Math.min(seek ?? (wiim ? (remote?.position ?? 0) : time), total || Infinity)

  const toggle = (): void => {
    const a = audio.current!
    if (!loaded) onStart()
    else if (wiim) control(paused ? 'resume' : 'pause')
    else if (a.paused) a.play().catch(() => {})
    else a.pause()
  }
  const next = (): void => (wiim ? control('next') : onNext())
  const prev = (): void => {
    if (wiim) pos > 3 ? control('seek', 0) : control('prev')
    else if (audio.current!.currentTime > 3) audio.current!.currentTime = 0
    else onPrev()
  }
  const changeVolume = (v: number): void => {
    if (!wiim) {
      setVolume(v)
      setMuted(false)
      return
    }
    setDraft(v)
    clearTimeout(draftTimer.current)
    draftTimer.current = setTimeout(() => {
      control('volume', v * 100)
      draftTimer.current = setTimeout(() => setDraft(null), 1500)
    }, 150)
  }
  const commit = (): void => {
    if (seek === null) return
    if (wiim) {
      control('seek', seek)
      setTimeout(() => setSeek(null), 1200)
      return
    }
    audio.current!.currentTime = seek
    setTime(seek)
    setSeek(null)
  }

  const latest = useRef({ toggle, prev, next })
  latest.current = { toggle, prev, next }
  useEffect(() => {
    const ms = navigator.mediaSession
    ms.setActionHandler('play', () => latest.current.toggle())
    ms.setActionHandler('pause', () => latest.current.toggle())
    ms.setActionHandler('nexttrack', () => latest.current.next())
    ms.setActionHandler('previoustrack', () => latest.current.prev())
    const key = (e: KeyboardEvent): void => {
      const el = e.target as HTMLElement
      if (e.code !== 'Space' || el.closest('input, button, dialog')) return
      e.preventDefault()
      latest.current.toggle()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  useEffect(() => {
    if (now) navigator.mediaSession.metadata = new MediaMetadata({ title: now.title, artist: now.artist })
  }, [now?.title, now?.artist])

  const fill = (v: number): CSSProperties => ({ '--fill': `${v * 100}%` }) as CSSProperties
  const pick = (f: () => void) => () => {
    menu.current?.hidePopover()
    f()
  }
  const title = wiim ? (remote ? remote.title || 'Rien en lecture' : `${wiimName} ne répond pas`) : (now?.title ?? 'Rien en lecture')
  const subtitle = wiim
    ? !remote ? 'Nouvelle tentative en cours…' : remote.state === 'loading' ? 'Chargement…' : remote.artist
    : now ? (waiting ? 'Chargement…' : now.artist) : 'Double-cliquez sur un morceau'

  return (
    <footer className="player glass" aria-label="Lecteur">
      <audio ref={audio}
        onPlay={() => setPaused(false)} onPause={() => setPaused(true)}
        onPlaying={() => setWaiting(false)} onWaiting={() => setWaiting(true)}
        onTimeUpdate={(e) => {
          setTime(e.currentTarget.currentTime)
          localTime.current = e.currentTarget.currentTime
        }}
        onDurationChange={(e) => setLength(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : null)}
        onEnded={onNext}
        onError={() => {
          setWaiting(false)
          setPaused(true)
          if (now) onError(`Lecture impossible : ${now.title}`)
        }} />
      <div className="now">
        <Cover path={wiim ? remotePath : (now?.path ?? null)} size={160} version={version} fallback="note" />
        <div className="now-text">
          <strong>{title}</strong>
          <span>{subtitle}</span>
        </div>
      </div>
      <div className="transport">
        <button className="icon-btn" aria-label="Précédent" disabled={!loaded} onClick={prev}><Icon name="prev" size={20} /></button>
        <button className="play" aria-label={paused ? 'Lecture' : 'Pause'} disabled={wiim && !remote} onClick={toggle}><Icon name={paused ? 'play' : 'pause'} size={22} /></button>
        <button className="icon-btn" aria-label="Suivant" disabled={wiim ? !loaded : !hasNext} onClick={next}><Icon name="next" size={20} /></button>
      </div>
      <div className="progress">
        <span className="time">{formatTime(loaded ? pos : null)}</span>
        <input type="range" aria-label="Position" min={0} max={total || 1} step={0.1} value={loaded ? pos : 0} disabled={!loaded || !total}
          style={fill(loaded && total ? pos / total : 0)}
          onChange={(e) => setSeek(Number(e.target.value))}
          onPointerUp={commit} onKeyUp={commit} onBlur={commit} />
        <span className="time">{formatTime(loaded ? total || null : null)}</span>
      </div>
      <div className="volume">
        <button className="icon-btn" aria-label={muted ? 'Rétablir le son' : 'Couper le son'} disabled={wiim && !remote}
          onClick={() => (wiim ? control('mute', muted ? 0 : 1) : setMuted(!muted))}>
          <Icon name={muted || !volume ? 'mute' : 'volume'} />
        </button>
        <input type="range" aria-label="Volume" min={0} max={1} step={0.01} value={muted ? 0 : volume} disabled={wiim && !remote}
          style={fill(muted ? 0 : volume)} onChange={(e) => changeVolume(Number(e.target.value))} />
      </div>
      <button className={'output' + (wiim ? ' active' : '')} popoverTarget="output" title="Choisir l'appareil de lecture">
        <Icon name={wiim ? 'cast' : 'screen'} /><span>{wiim ? wiimName : 'Ce PC'}</span>
      </button>
      <div id="output" popover="auto" ref={menu} className="menu output-menu">
        <button className={wiim ? '' : 'current'} onClick={pick(() => onOutput('pc'))}><Icon name="screen" />Ce PC</button>
        <button className={wiim ? 'current' : ''} onClick={pick(() => onOutput('wiim'))}><Icon name="cast" />{wiimName ?? 'Configurer un WiiM…'}</button>
        {wiimName && (
          <div className="menu-group">
            <button disabled={!now || busy} onClick={pick(onSendTrack)}><Icon name="note" />Envoyer le morceau en cours</button>
            <button disabled={!canSendList || busy} onClick={pick(onSendList)}><Icon name="play" /><span>Envoyer « {listName} »</span></button>
          </div>
        )}
      </div>
    </footer>
  )
}
