import { useState } from 'react'
import type { FolderCheck, Settings, WiimDevice } from '../../shared/types'
import { Modal } from './ui'

export function SettingsDialog({ initial, onSave, onClose }: {
  initial: Settings; onSave: (s: Settings, nasPassword: string | null) => Promise<void>; onClose?: () => void
}) {
  const [s, setS] = useState(initial)
  const [checks, setChecks] = useState<{ music?: FolderCheck; lists?: FolderCheck }>({})
  const [busy, setBusy] = useState(false)
  const [host, setHost] = useState(initial.wiim?.host ?? '')
  const [password, setPassword] = useState<string | null>(null)
  const [found, setFound] = useState<WiimDevice[] | 'searching' | null>(null)
  const [wiimError, setWiimError] = useState('')

  const discover = async (): Promise<void> => {
    setFound('searching')
    setWiimError('')
    try {
      const list = await window.api.wiimDiscover()
      setFound(list)
      if (list.length === 1) setHost(list[0]!.host)
    } catch (e) {
      setFound(null)
      setWiimError((e as Error).message)
    }
  }
  const example = window.api.platform === 'win32' ? '\\\\NAS\\Partage\\' : '/mnt/nas/'

  const save = async (): Promise<void> => {
    setBusy(true)
    try {
      const [music, lists] = await Promise.all([
        window.api.checkFolder(s.musicDir, false),
        window.api.checkFolder(s.playlistsDir, true)
      ])
      setChecks({ music, lists })
      let wiim: WiimDevice | null = null
      setWiimError('')
      if (host.trim()) {
        try {
          // Un WiiM éteint ne doit pas empêcher de garder un réglage déjà validé.
          wiim = host.trim() === initial.wiim?.host ? initial.wiim : await window.api.wiimProbe(host.trim())
        } catch (e) {
          return setWiimError((e as Error).message)
        }
      }
      if (music.ok && lists.ok) await onSave({ ...s, wiim }, password)
    } catch (e) {
      setWiimError((e as Error).message)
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
        <fieldset className="setting">
          <legend>Lecture sur le WiiM (facultatif)</legend>
          <div className="row">
            <input className="field" value={host} placeholder="Adresse IP du WiiM" aria-label="Adresse IP du WiiM" spellCheck={false}
              onChange={(e) => setHost(e.target.value)} />
            <button type="button" className="btn" disabled={found === 'searching'} onClick={() => void discover()}>
              {found === 'searching' ? 'Recherche…' : 'Rechercher'}
            </button>
          </div>
          {Array.isArray(found) && (found.length
            ? <div className="row wrap">{found.map((d) => (
              <button type="button" key={d.host} className={'btn' + (d.host === host ? ' chosen' : '')} onClick={() => setHost(d.host)}>{d.name} ({d.host})</button>
            ))}</div>
            : <p>Aucun WiiM trouvé. Son adresse IP est indiquée dans WiiM Home.</p>)}
          {wiimError && <p className="error" role="alert">{wiimError}</p>}
          <div className="row">
            <input className="field" value={s.nasUser} placeholder="Compte NAS du WiiM" aria-label="Compte NAS du WiiM" autoComplete="off" spellCheck={false}
              onChange={(e) => setS({ ...s, nasUser: e.target.value })} />
            <input className="field" type="password" value={password ?? ''} aria-label="Mot de passe NAS du WiiM" autoComplete="new-password"
              placeholder={initial.hasNasPassword ? 'Mot de passe enregistré' : 'Mot de passe'}
              onChange={(e) => setPassword(e.target.value || null)} />
          </div>
          <p className="note">
            Utilisez un compte en lecture seule, jamais « admin » : le WiiM laisse ce mot de passe lisible sur votre réseau local.
          </p>
        </fieldset>
        <div className="modal-actions">
          {onClose && <button type="button" className="btn" onClick={onClose}>Annuler</button>}
          <button className="btn primary" disabled={busy}>{busy ? 'Vérification…' : 'Vérifier et enregistrer'}</button>
        </div>
      </form>
    </Modal>
  )
}
