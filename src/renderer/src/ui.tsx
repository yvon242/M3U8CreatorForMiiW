import { useEffect, useRef, useState, type ReactNode } from 'react'
import { tr } from '../../shared/i18n'

const PATHS = {
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  note: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
  chevron: 'M9 6l6 6-6 6',
  down: 'M6 9l6 6 6-6',
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  refresh: 'M20 11a8 8 0 0 0-14.5-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14.5 4l1.5-2M20 20v-5h-5',
  download: 'M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 19.5h14',
  undo: 'M8 5L4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11h-3',
  pencil: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  copy: 'M10 8.5h8a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5h-8A1.5 1.5 0 0 1 8.5 18v-8A1.5 1.5 0 0 1 10 8.5zM5.5 15.5A1.5 1.5 0 0 1 4.5 14V6A1.5 1.5 0 0 1 6 4.5h8a1.5 1.5 0 0 1 1.5 1',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  volume: 'M4 9.5v5h3.5L12 19V5L7.5 9.5zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',
  mute: 'M4 9.5v5h3.5L12 19V5L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5',
  play: 'M8 5.5v13l11-6.5z',
  pause: 'M8 5.5h3v13H8zM14 5.5h3v13h-3z',
  prev: 'M18 6v12l-9-6zM6 6h2v12H6z',
  next: 'M6 6v12l9-6zM16 6h2v12h-2z',
  cast: 'M7 3h10a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 17 21H7a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 7 3zM12 17.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM12 7v.01',
  screen: 'M4 5h16v11H4zM9 20h6M12 16v4',
  alert: 'M12 4l9 16H3zM12 10v4M12 17v.5',
  radio: 'M12 13a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM8 15.5a5 5 0 0 1 0-8M16 7.5a5 5 0 0 1 0 8M5 18a9 9 0 0 1 0-13M19 5a9 9 0 0 1 0 13'
}
const SOLID = new Set(['play', 'pause', 'prev', 'next'])

export function Icon({ name, size = 18 }: { name: keyof typeof PATHS; size?: number }) {
  const solid = SOLID.has(name)
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill={solid ? 'currentColor' : 'none'}
      stroke="currentColor" strokeWidth={solid ? 1 : 1.7} strokeLinecap="round" strokeLinejoin="round">
      <path d={PATHS[name]} />
    </svg>
  )
}

export const coverUrl = (p: string, size: number, version: number): string =>
  `media://cover/?p=${encodeURIComponent(p)}&s=${size}&v=${version}`

/** Pochette du dossier ou du morceau ; l'icône de repli reste visible tant qu'il n'y en a pas. */
export function Cover({ path, size = 96, version, fallback }: {
  path: string | null; size?: number; version: number; fallback: 'folder' | 'note' | 'radio' | 'alert'
}) {
  const src = path ? coverUrl(path, size, version) : null
  const [loaded, setLoaded] = useState<string | null>(null)
  return (
    <span className={'cover' + (src && loaded === src ? ' has-image' : '')}>
      <Icon name={fallback} />
      {src && (
        <img key={src} src={src} alt="" loading="lazy" draggable={false}
          onLoad={() => setLoaded(src)} onError={() => setLoaded(null)} />
      )}
    </span>
  )
}

export function Modal({ title, onClose, children }: { title: string; onClose?: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog ref={ref} className="modal glass" aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        onClose?.()
      }}>
      <h2>{title}</h2>
      {children}
    </dialog>
  )
}

export interface Ask {
  title: string
  text?: string
  /** Présent : demande une saisie. */
  input?: string
  validate?: (v: string) => string | null
  actions: { id: string; label: string; kind?: 'primary' | 'danger' }[]
  resolve: (r: { id: string; value: string } | null) => void
}

export function AskDialog({ ask }: { ask: Ask }) {
  const [value, setValue] = useState(ask.input ?? '')
  const [error, setError] = useState<string | null>(null)
  const submit = (id: string): void => {
    const bad = ask.input !== undefined ? ask.validate?.(value) : null
    if (bad) setError(bad)
    else ask.resolve({ id, value: value.trim() })
  }
  return (
    <Modal title={ask.title} onClose={() => ask.resolve(null)}>
      <form onSubmit={(e) => {
        e.preventDefault()
        submit(ask.actions[0]!.id)
      }}>
        {ask.text && <p>{ask.text}</p>}
        {ask.input !== undefined && (
          <input className="field" autoFocus value={value} aria-label={tr.name} onFocus={(e) => e.target.select()}
            onChange={(e) => {
              setValue(e.target.value)
              setError(null)
            }} />
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={() => ask.resolve(null)}>{tr.cancel}</button>
          {[...ask.actions].reverse().map((a) => (
            <button key={a.id} type={a === ask.actions[0] ? 'submit' : 'button'} className={'btn ' + (a.kind ?? '')}
              onClick={a === ask.actions[0] ? undefined : () => submit(a.id)}>{a.label}</button>
          ))}
        </div>
      </form>
    </Modal>
  )
}
