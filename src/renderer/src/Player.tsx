import { useEffect, useRef, useState } from 'react'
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

export function Player({ now, version, onNext, onPrev, onStart, onError, hasNext }: {
  now: NowPlaying | null
  version: number
  hasNext: boolean
  onNext: () => void
  onPrev: () => void
  onStart: () => void
  onError: (msg: string) => void
}) {
  const audio = useRef<HTMLAudioElement>(null)
  const [paused, setPaused] = useState(true)
  const [waiting, setWaiting] = useState(false)
  const [time, setTime] = useState(0)
  const [length, setLength] = useState<number | null>(null)
  const [seek, setSeek] = useState<number | null>(null)
  const [volume, setVolume] = useState(() => Number(localStorage.getItem('volume') ?? 0.8))
  const [muted, setMuted] = useState(false)

  useEffect(() => {
    const a = audio.current!
    if (!now) return
    a.src = `media://audio/?p=${encodeURIComponent(now.path)}`
    setTime(0)
    setLength(null)
    setSeek(null)
    setWaiting(true)
    a.play().catch(() => {}) // les échecs réels passent par onError
  }, [now?.token])

  useEffect(() => {
    audio.current!.volume = volume
    audio.current!.muted = muted
    localStorage.setItem('volume', String(volume))
  }, [volume, muted])

  const toggle = (): void => {
    const a = audio.current!
    if (!now) onStart()
    else if (a.paused) a.play().catch(() => {})
    else a.pause()
  }
  const prev = (): void => {
    if (audio.current!.currentTime > 3) audio.current!.currentTime = 0
    else onPrev()
  }

  const latest = useRef({ toggle, prev, onNext })
  latest.current = { toggle, prev, onNext }
  useEffect(() => {
    const ms = navigator.mediaSession
    ms.setActionHandler('play', () => latest.current.toggle())
    ms.setActionHandler('pause', () => latest.current.toggle())
    ms.setActionHandler('nexttrack', () => latest.current.onNext())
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

  const total = length ?? now?.duration ?? 0
  const pos = Math.min(seek ?? time, total || Infinity)
  const pct = (v: number): React.CSSProperties => ({ '--fill': `${v * 100}%` }) as React.CSSProperties

  return (
    <footer className="player glass" aria-label="Lecteur">
      <audio ref={audio}
        onPlay={() => setPaused(false)} onPause={() => setPaused(true)}
        onPlaying={() => setWaiting(false)} onWaiting={() => setWaiting(true)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onDurationChange={(e) => setLength(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : null)}
        onEnded={onNext}
        onError={() => {
          setWaiting(false)
          setPaused(true)
          if (now) onError(`Lecture impossible : ${now.title}`)
        }} />
      <div className="now">
        <Cover path={now?.path ?? null} size={160} version={version} fallback="note" />
        <div className="now-text">
          <strong>{now?.title ?? 'Rien en lecture'}</strong>
          <span>{now ? (waiting ? 'Chargement…' : now.artist) : 'Double-cliquez sur un morceau'}</span>
        </div>
      </div>
      <div className="transport">
        <button className="icon-btn" aria-label="Précédent" disabled={!now} onClick={prev}><Icon name="prev" size={20} /></button>
        <button className="play" aria-label={paused ? 'Lecture' : 'Pause'} onClick={toggle}><Icon name={paused ? 'play' : 'pause'} size={22} /></button>
        <button className="icon-btn" aria-label="Suivant" disabled={!hasNext} onClick={onNext}><Icon name="next" size={20} /></button>
      </div>
      <div className="progress">
        <span className="time">{formatTime(now ? pos : null)}</span>
        <input type="range" aria-label="Position" min={0} max={total || 1} step={0.1} value={now ? pos : 0} disabled={!now || !total}
          style={pct(now && total ? pos / total : 0)}
          onChange={(e) => setSeek(Number(e.target.value))}
          onPointerUp={() => commit()} onKeyUp={() => commit()} onBlur={() => commit()} />
        <span className="time">{formatTime(now ? total || null : null)}</span>
      </div>
      <div className="volume">
        <button className="icon-btn" aria-label={muted ? 'Rétablir le son' : 'Couper le son'} onClick={() => setMuted(!muted)}>
          <Icon name={muted || !volume ? 'mute' : 'volume'} />
        </button>
        <input type="range" aria-label="Volume" min={0} max={1} step={0.01} value={muted ? 0 : volume} style={pct(muted ? 0 : volume)}
          onChange={(e) => {
            setVolume(Number(e.target.value))
            setMuted(false)
          }} />
      </div>
    </footer>
  )

  function commit(): void {
    if (seek === null) return
    audio.current!.currentTime = seek
    setTime(seek)
    setSeek(null)
  }
}
