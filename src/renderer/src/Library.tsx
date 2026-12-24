import { useEffect, useState, type DragEvent, type KeyboardEvent } from 'react'
import type { Entry, Listing } from '../../shared/types'
import { Cover, Icon } from './ui'

export interface Source {
  path: string
  kind: 'dir' | 'file'
}
export const DRAG_SOURCE = 'application/x-m3u-source'

interface Common {
  version: number
  playing: string | null
  onAdd: (s: Source) => void
  /** `siblings` : morceaux enchaînés après celui-ci. */
  onPlay: (path: string, siblings: string[]) => void
}

export function Library({ root, ...c }: Common & { root: string }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Entry[] | null>(null)
  const [error, setError] = useState('')
  const q = query.trim()

  useEffect(() => {
    setResults(null)
    setError('')
    if (q.length < 2) return
    let live = true
    const t = setTimeout(() => {
      window.api.search(q).then((r) => live && setResults(r), (e: Error) => live && setError(e.message))
    }, 250)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [q, root, c.version])

  return (
    <>
      <div className="search">
        <Icon name="search" size={16} />
        <input value={query} placeholder="Rechercher un titre, un artiste…" aria-label="Rechercher dans la bibliothèque"
          onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setQuery('')} />
        {query && <button className="icon-btn" aria-label="Effacer la recherche" onClick={() => setQuery('')}><Icon name="close" size={14} /></button>}
      </div>
      <div className="tree scroll" role="tree" aria-label="Bibliothèque" onKeyDown={navigate}>
        {q.length >= 2 ? (
          error ? <p className="hint error">{error}</p>
            : !results ? <p className="hint">Recherche… La première parcourt toute la bibliothèque.</p>
              : !results.length ? <p className="hint">Aucun fichier ne correspond à « {q} ».</p>
                : results.map((f) => (
                  <FileRow key={f.path} file={f} depth={0} {...c} siblings={[f.path]}
                    detail={f.path.slice(root.length).split(/[\\/]/).filter(Boolean).slice(0, -1).join(' › ')} />
                ))
        ) : (
          <Children key={root + c.version} dir={root} depth={0} {...c} />
        )}
      </div>
    </>
  )
}

function Children({ dir, depth, ...c }: Common & { dir: string; depth: number }) {
  const [state, setState] = useState<Listing | string | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let live = true
    setState(null)
    window.api.listDir(dir).then((l) => live && setState(l), (e: Error) => live && setState(e.message))
    return () => {
      live = false
    }
  }, [dir, attempt])
  const pad = { paddingLeft: 14 + depth * 18 }
  if (state === null) return <p className="hint" style={pad}>Chargement…</p>
  if (typeof state === 'string') {
    return (
      <div className="hint error" style={pad}>
        {state} <button className="link" onClick={() => setAttempt(attempt + 1)}>Réessayer</button>
      </div>
    )
  }
  if (!state.dirs.length && !state.files.length) return <p className="hint" style={pad}>Aucun morceau ici.</p>
  const siblings = state.files.map((f) => f.path)
  return (
    <>
      {state.dirs.map((d) => <DirRow key={d.path} dir={d} depth={depth} {...c} />)}
      {state.files.map((f) => <FileRow key={f.path} file={f} depth={depth} siblings={siblings} {...c} />)}
    </>
  )
}

const drag = (s: Source) => (e: DragEvent): void => {
  e.dataTransfer.setData(DRAG_SOURCE, JSON.stringify(s))
  e.dataTransfer.effectAllowed = 'copy'
}

function DirRow({ dir, depth, ...c }: Common & { dir: Entry; depth: number }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <div className="node" role="treeitem" aria-expanded={open} aria-level={depth + 1} tabIndex={0} title={dir.name}
        style={{ paddingLeft: 6 + depth * 18 }} draggable onDragStart={drag({ path: dir.path, kind: 'dir' })}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return
          if (e.key === 'Enter' || (e.key === 'ArrowRight' && !open) || (e.key === 'ArrowLeft' && open)) {
            e.preventDefault()
            setOpen(!open)
          }
        }}>
        <span className={'chevron' + (open ? ' open' : '')}><Icon name="chevron" size={14} /></span>
        <Cover path={dir.path} version={c.version} fallback="folder" />
        <span className="node-text"><span className="node-name">{dir.name}</span></span>
        <AddButton label={`Ajouter le dossier ${dir.name}`} onClick={() => c.onAdd({ path: dir.path, kind: 'dir' })} />
      </div>
      {open && <Children dir={dir.path} depth={depth + 1} {...c} />}
    </>
  )
}

function FileRow({ file, depth, siblings, detail, ...c }: Common & {
  file: Entry; depth: number; siblings: string[]; detail?: string
}) {
  const play = (): void => c.onPlay(file.path, siblings)
  return (
    <div className={'node file' + (c.playing === file.path ? ' playing' : '')} role="treeitem" aria-level={depth + 1}
      tabIndex={0} title={`${file.name}\nDouble-clic pour écouter`} style={{ paddingLeft: 26 + depth * 18 }}
      draggable onDragStart={drag({ path: file.path, kind: 'file' })} onDoubleClick={play}
      onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && play()}>
      <Icon name="note" size={15} />
      <span className="node-text">
        <span className="node-name">{file.name.replace(/\.[^.]+$/, '')}</span>
        {detail && <span className="node-detail">{detail}</span>}
      </span>
      <AddButton label={`Ajouter ${file.name}`} onClick={() => c.onAdd({ path: file.path, kind: 'file' })} />
    </div>
  )
}

function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button className="icon-btn add" aria-label={label} title="Ajouter à la playlist"
      onDoubleClick={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}><Icon name="plus" size={16} /></button>
  )
}

function navigate(e: KeyboardEvent<HTMLDivElement>): void {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  const rows = [...e.currentTarget.querySelectorAll<HTMLElement>('.node')]
  const i = rows.indexOf((document.activeElement as HTMLElement).closest('.node') as HTMLElement)
  e.preventDefault()
  rows[i + (e.key === 'ArrowDown' ? 1 : -1)]?.focus()
}
