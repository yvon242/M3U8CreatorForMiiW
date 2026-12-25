import { app, BrowserWindow } from 'electron'
import logo from '../../build/icon.svg?raw'
import { tr } from '../shared/i18n'

/** Durée minimale d'affichage : en dessous, l'écran ne ferait que clignoter. */
const MIN_MS = 1400
/** Au-delà, on affiche l'application quoi qu'il arrive. */
const MAX_MS = 8000

const page = (): string => `<!doctype html><meta charset="utf-8"><title>M3U8 Creator for WiiM</title><style>
html, body { height: 100%; margin: 0; overflow: hidden; background: transparent; user-select: none; cursor: default; }
body { display: grid; place-items: center; font: 14px 'Segoe UI Variable Text', 'Segoe UI', Inter, Cantarell, sans-serif; color: #eef4f2; }
main { box-sizing: border-box; width: 380px; height: 300px; display: flex; flex-direction: column; align-items: center; justify-content: center; border-radius: 28px;
  border: 1px solid rgb(255 255 255 / .16); border-top-color: rgb(255 255 255 / .34);
  background: radial-gradient(80% 90% at 10% 0, #1f5a5c, transparent 70%), radial-gradient(70% 80% at 100% 15%, #6b4526, transparent 70%), #0f191d;
  box-shadow: 0 14px 30px rgb(0 0 0 / .45); animation: in .35s ease-out; }
svg { width: 108px; height: 108px; }
svg > rect:nth-of-type(n+3) { transform-box: fill-box; transform-origin: left; animation: line .45s .2s cubic-bezier(.2,.8,.2,1) backwards; }
svg > rect:nth-of-type(4) { animation-delay: .34s; }
svg > rect:nth-of-type(5) { animation-delay: .48s; }
svg > path { transform-box: fill-box; transform-origin: center; animation: play .4s .62s cubic-bezier(.2,.8,.2,1) backwards; }
h1 { margin: 18px 0 2px; font-size: 22px; font-weight: 600; letter-spacing: -.01em; }
p { margin: 0; color: #afbfbc; font-size: 13px; }
i { position: relative; width: 150px; height: 3px; margin-top: 22px; border-radius: 3px; overflow: hidden; background: rgb(255 255 255 / .14); }
i::after { content: ''; position: absolute; inset: 0 60% 0 0; border-radius: 3px; background: #f3b765; animation: load 1.1s ease-in-out infinite; }
@keyframes in { from { opacity: 0; transform: scale(.96); } }
@keyframes line { from { transform: scaleX(0); } }
@keyframes play { from { opacity: 0; transform: translateX(-24px); } }
@keyframes load { from { transform: translateX(-110%); } to { transform: translateX(260%); } }
@media (prefers-reduced-motion: reduce) { * , *::after { animation: none !important; } }
</style><main role="status" aria-label="${tr.loading}">${logo}<h1>M3U8 Creator for WiiM</h1><p>${app.getVersion()}</p><i></i></main>`

/** Affiche l'écran de démarrage, puis `win` dès que son contenu est prêt. */
export function showSplash(): (win: BrowserWindow) => void {
  const splash = new BrowserWindow({
    width: 440, height: 360, center: true, show: false, frame: false, transparent: true, hasShadow: false,
    resizable: false, maximizable: false, minimizable: false, fullscreenable: false, skipTaskbar: true,
    title: 'M3U8 Creator for WiiM', webPreferences: { sandbox: true, contextIsolation: true, javascript: false }
  })
  const minimum = new Promise<void>((done) => {
    splash.once('ready-to-show', () => {
      if (!splash.isDestroyed()) splash.show()
      setTimeout(done, MIN_MS)
    })
  })
  void splash.loadURL('data:text/html;charset=utf-8;base64,' + Buffer.from(page()).toString('base64')).catch(() => {})

  return (win) => {
    const ready = new Promise<void>((done) => win.once('ready-to-show', () => done()))
    const limit = new Promise<void>((done) => setTimeout(done, MAX_MS))
    void Promise.race([Promise.all([minimum, ready]), limit]).then(() => {
      if (!win.isDestroyed()) win.show()
      if (!splash.isDestroyed()) splash.destroy()
    })
  }
}
