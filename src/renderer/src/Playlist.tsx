import { useState, type DragEvent, type KeyboardEvent, type MouseEvent } from 'react'
import type { PlaylistEntry, TrackMeta } from '../../shared/types'
import { formatTime } from '../../shared/util'
import { DRAG_SOURCE, type Source } from './Library'
import { Cover, Icon } from './ui'

export interface Item extends PlaylistEntry {
  id: string
}
const DRAG_ROWS = 'application/x-m3u-rows'

/** Les balises du fichier priment ; à défaut, ce que la playlist indiquait. */
export function display(i: Item, meta: Record<string, TrackMeta>) {
  const m = i.path ? meta[i.path] : undefined
  const file = (i.path ?? i.raw ?? '').split(/[\\/]/).pop()!.replace(/\.[^.]+$/, '')
  return {
    title: m?.title || i.title || file,
    artist: m?.artist ?? '',
    album: m?.album ?? '',
    duration: m?.duration ?? i.duration
  }
}

export function PlaylistView({ items, meta, version, playingId, selected, onSelect, onMove, onDropSource, onRemove, onPlay }: {
  items: Item[]
  meta: Record<string, TrackMeta>
  version: number
  playingId: string | null
  selected: Set<string>
  onSelect: (s: Set<string>) => void
  onMove: (ids: Set<string>, index: number) => void
  onDropSource: (s: Source, index: number) => void
  onRemove: (ids: Set<string>) => void
  onPlay: (id: string) => void
}) {
  const [drop, setDrop] = useState<number | null>(null)
  const [anchor, setAnchor] = useState<string | null>(null)

  const over = (e: DragEvent, index: number): void => {
    const t = e.dataTransfer.types
    if (!t.includes(DRAG_ROWS) && !t.includes(DRAG_SOURCE)) return
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = t.includes(DRAG_ROWS) ? 'move' : 'copy'
    setDrop(index)
  }
  const dropped = (e: DragEvent): void => {
    e.preventDefault()
    const index = drop ?? items.length
    setDrop(null)
    const src = e.dataTransfer.getData(DRAG_SOURCE)
    const rows = e.dataTransfer.getData(DRAG_ROWS)
    if (src) onDropSource(JSON.parse(src) as Source, index)
    else if (rows) onMove(new Set(JSON.parse(rows) as string[]), index)
  }
  const click = (e: MouseEvent, id: string): void => {
    if (e.shiftKey && anchor) {
      const a = items.findIndex((i) => i.id === anchor)
      const b = items.findIndex((i) => i.id === id)
      if (a >= 0) return onSelect(new Set(items.slice(Math.min(a, b), Math.max(a, b) + 1).map((i) => i.id)))
    }
    setAnchor(id)
    if (e.ctrlKey || e.metaKey) {
      const next = new Set(selected)
      if (!next.delete(id)) next.add(id)
      onSelect(next)
    } else onSelect(new Set([id]))
  }
  const key = (e: KeyboardEvent, item: Item, index: number): void => {
    if (e.target !== e.currentTarget) return
    const ids = selected.has(item.id) ? selected : new Set([item.id])
    if (e.key === 'Enter') onPlay(item.id)
    else if (e.key === 'Delete') onRemove(ids)
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const up = e.key === 'ArrowUp'
      if (e.altKey) {
        const at = items.map((i, n) => (ids.has(i.id) ? n : -1)).filter((n) => n >= 0)
        onMove(ids, up ? Math.max(0, at[0]! - 1) : Math.min(items.length, at.at(-1)! + 2))
      } else {
        const next = items[index + (up ? -1 : 1)]
        if (next) {
          onSelect(new Set([next.id]))
          setAnchor(next.id)
          ;((up ? e.currentTarget.previousElementSibling : e.currentTarget.nextElementSibling) as HTMLElement).focus()
        }
      }
    } else return
    e.preventDefault()
  }

  return (
    <div className={'tracks scroll' + (drop !== null && !items.length ? ' target' : '')}
      onDragOver={(e) => over(e, items.length)} onDrop={dropped}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDrop(null)}>
      {!items.length ? (
        <div className="empty">
          <Icon name="note" size={34} />
          <h2>Cette playlist est vide</h2>
          <p>Glissez ici des morceaux ou des dossiers entiers, ou utilisez le bouton + de la bibliothèque.</p>
        </div>
      ) : (
        <div role="listbox" aria-multiselectable aria-label="Morceaux de la playlist">
          {items.map((i, n) => {
            const d = display(i, meta)
            const playing = playingId === i.id
            const cls = ['track', selected.has(i.id) && 'selected', playing && 'playing', i.status === 'missing' && 'missing',
              drop === n && 'drop-before', drop === n + 1 && n === items.length - 1 && 'drop-after']
            return (
              <div key={i.id} className={cls.filter(Boolean).join(' ')} role="option" aria-selected={selected.has(i.id)} tabIndex={0}
                draggable
                onDragStart={(e) => {
                  const ids = selected.has(i.id) ? items.filter((x) => selected.has(x.id)).map((x) => x.id) : [i.id]
                  e.dataTransfer.setData(DRAG_ROWS, JSON.stringify(ids))
                  e.dataTransfer.effectAllowed = 'move'
                }}
                onDragEnd={() => setDrop(null)}
                onDragOver={(e) => {
                  const r = e.currentTarget.getBoundingClientRect()
                  over(e, e.clientY < r.top + r.height / 2 ? n : n + 1)
                }}
                onClick={(e) => click(e, i.id)} onDoubleClick={() => onPlay(i.id)} onKeyDown={(e) => key(e, i, n)}>
                <span className="num">{playing ? <Icon name="play" size={12} /> : n + 1}</span>
                <Cover path={i.path} version={version} fallback={i.status === 'stream' ? 'radio' : i.status === 'missing' ? 'alert' : 'note'} />
                <span className="track-main">
                  <span className="track-title">{d.title}</span>
                  <span className="track-artist" title={i.raw ?? undefined}>
                    {i.status === 'missing' ? `Introuvable : ${i.raw}` : i.status === 'stream' ? i.raw : d.artist}
                  </span>
                </span>
                <span className="track-album">{d.album}</span>
                <span className="time">{formatTime(d.duration)}</span>
                <button className="icon-btn" aria-label={`Retirer ${d.title}`} title="Retirer" onDoubleClick={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation()
                    onRemove(new Set([i.id]))
                  }}><Icon name="close" size={15} /></button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
