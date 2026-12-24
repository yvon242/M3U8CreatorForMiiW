import { useState } from 'react'
import type { FolderCheck, Settings } from '../../shared/types'
import { Modal } from './ui'

export function SettingsDialog({ initial, onSave, onClose }: {
  initial: Settings; onSave: (s: Settings) => Promise<void>; onClose?: () => void
}) {
  const [s, setS] = useState(initial)
  const [checks, setChecks] = useState<{ music?: FolderCheck; lists?: FolderCheck }>({})
  const [busy, setBusy] = useState(false)
  const example = window.api.platform === 'win32' ? '\\\\NAS\\Partage\\' : '/mnt/nas/'

  const save = async (): Promise<void> => {
    setBusy(true)
    try {
      const [music, lists] = await Promise.all([
        window.api.checkFolder(s.musicDir, false),
        window.api.checkFolder(s.playlistsDir, true)
      ])
      setChecks({ music, lists })
      if (music.ok && lists.ok) await onSave(s)
    } finally {
      setBusy(false)
    }
  }

  const folder = (key: 'musicDir' | 'playlistsDir', check: FolderCheck | undefined, label: string, placeholder: string) => (
    <div className="setting">
      <label htmlFor={key}>{label}</label>
      <div className="row">
        <input id={key} className="field" value={s[key]} placeholder={placeholder} spellCheck={false}
          onChange={(e) => setS({ ...s, [key]: e.target.value })} />
        <button type="button" className="btn" onClick={async () => {
          const p = await window.api.chooseFolder(s[key])
          if (p) setS((x) => ({ ...x, [key]: p }))
        }}>Parcourir…</button>
      </div>
      {check && <p className={check.ok ? 'good' : 'error'} role="status">{check.message}</p>}
    </div>
  )

  return (
    <Modal title="Paramètres" onClose={onClose}>
      <form onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}>
        <p>
          {window.api.platform === 'win32'
            ? "Dossiers partagés du NAS. Si Windows demande un identifiant, ouvrez d'abord le partage dans l'explorateur."
            : 'Dossiers du partage SMB, une fois celui-ci monté sur le système.'}
        </p>
        {folder('musicDir', checks.music, 'Dossier de la musique', example + 'Musique')}
        {folder('playlistsDir', checks.lists, 'Dossier des playlists', example + 'Playlists')}
        <fieldset className="setting">
          <legend>Chemins écrits dans les playlists</legend>
          <label className="radio">
            <input type="radio" name="style" checked={s.pathStyle === 'relative'} onChange={() => setS({ ...s, pathStyle: 'relative' })} />
            <span>Relatifs, conseillés pour le WiiM<code>../Musique/Album/01.flac</code></span>
          </label>
          <label className="radio">
            <input type="radio" name="style" checked={s.pathStyle === 'absolute'} onChange={() => setS({ ...s, pathStyle: 'absolute' })} />
            <span>Complets<code>{example}{window.api.platform === 'win32' ? 'Musique\\Album\\01.flac' : 'Musique/Album/01.flac'}</code></span>
          </label>
        </fieldset>
        <div className="modal-actions">
          {onClose && <button type="button" className="btn" onClick={onClose}>Annuler</button>}
          <button className="btn primary" disabled={busy}>{busy ? 'Vérification…' : 'Vérifier et enregistrer'}</button>
        </div>
      </form>
    </Modal>
  )
}
