import { useState } from 'react'
import { tr, type Language } from '../../shared/i18n'
import type { FolderCheck, Settings, WiimDevice } from '../../shared/types'
import { Modal } from './ui'

export function SettingsDialog({ initial, language, onLanguage, onSave, onClose }: {
  initial: Settings; language: Language; onLanguage: (l: Language) => void
  onSave: (s: Settings, nasPassword: string | null) => Promise<void>; onClose?: () => void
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
  const windows = window.api.platform === 'win32'
  const example = windows ? `\\\\NAS\\${tr.shareName}\\` : '/mnt/nas/'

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
          wiim = await window.api.wiimProbe(host.trim())
        } catch (e) {
          // Un WiiM éteint ne doit pas empêcher de garder un réglage déjà validé.
          if (host.trim() !== initial.wiim?.host) return setWiimError((e as Error).message)
          wiim = initial.wiim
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
        }}>{tr.browse}</button>
      </div>
      {check && <p className={check.ok ? 'good' : 'error'} role="status">{check.message}</p>}
    </div>
  )

  return (
    <Modal title={tr.settings} onClose={onClose}>
      <form onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}>
        <fieldset className="setting">
          <legend>{tr.language}</legend>
          <div className="segments">
            {([['fr', 'Français'], ['en', 'English']] as const).map(([l, label]) => (
              <label key={l} lang={l}>
                <input type="radio" name="language" checked={language === l} onChange={() => onLanguage(l)} />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <p>{windows ? tr.foldersWindows : tr.foldersLinux}</p>
        {folder('musicDir', checks.music, tr.musicFolder, example + tr.musicName)}
        {folder('playlistsDir', checks.lists, tr.playlistsFolder, example + 'Playlists')}
        <fieldset className="setting">
          <legend>{tr.pathsTitle}</legend>
          <label className="radio">
            <input type="radio" name="style" checked={s.pathStyle === 'relative'} onChange={() => setS({ ...s, pathStyle: 'relative' })} />
            <span>{tr.pathsRelative}<code>../{tr.musicName}/Album/01.flac</code></span>
          </label>
          <label className="radio">
            <input type="radio" name="style" checked={s.pathStyle === 'absolute'} onChange={() => setS({ ...s, pathStyle: 'absolute' })} />
            <span>{tr.pathsAbsolute}<code>{example}{tr.musicName}{windows ? '\\Album\\01.flac' : '/Album/01.flac'}</code></span>
          </label>
        </fieldset>
        <fieldset className="setting">
          <legend>{tr.wiimTitle}</legend>
          <div className="row">
            <input className="field" value={host} placeholder={tr.wiimAddress} aria-label={tr.wiimAddress} spellCheck={false}
              onChange={(e) => setHost(e.target.value)} />
            <button type="button" className="btn" disabled={found === 'searching'} onClick={() => void discover()}>
              {found === 'searching' ? tr.finding : tr.find}
            </button>
          </div>
          {Array.isArray(found) && (found.length
            ? <div className="row wrap">{found.map((d) => (
              <button type="button" key={d.host} className={'btn' + (d.host === host ? ' chosen' : '')} onClick={() => setHost(d.host)}>{d.name} ({d.host})</button>
            ))}</div>
            : <p>{tr.noWiimFound}</p>)}
          {wiimError && <p className="error" role="alert">{wiimError}</p>}
          <div className="row">
            <input className="field" value={s.nasUser} placeholder={tr.nasUser} aria-label={tr.nasUser} autoComplete="off" spellCheck={false}
              onChange={(e) => setS({ ...s, nasUser: e.target.value })} />
            <input className="field" type="password" value={password ?? ''} aria-label={tr.nasPassword} autoComplete="new-password"
              placeholder={initial.hasNasPassword ? tr.passwordSaved : tr.password}
              onChange={(e) => setPassword(e.target.value || null)} />
          </div>
          <p className="note">
            {tr.nasNote}
          </p>
        </fieldset>
        <div className="modal-actions">
          {onClose && <button type="button" className="btn" onClick={onClose}>{tr.cancel}</button>}
          <button className="btn primary" disabled={busy}>{busy ? tr.checking : tr.checkAndSave}</button>
        </div>
      </form>
    </Modal>
  )
}
