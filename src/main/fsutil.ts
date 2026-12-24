import path from 'node:path'

export const AUDIO = /\.(mp3|flac|m4a|aac|ogg|oga|opus|wav|alac|aiff?|wma|dsf|dff|ape|wv)$/i
/** Dossiers système des NAS (Synology, QNAP) et de Windows. */
const HIDDEN = /^(\.|@|#recycle$|#snapshot$|\$recycle\.bin$|system volume information$)/i

export const isHidden = (name: string): boolean => HIDDEN.test(name)

const collator = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' })
export const byName = (a: { name: string }, b: { name: string }): number => collator.compare(a.name, b.name)

export function isInside(root: string, target: string): boolean {
  if (!root) return false
  const rel = path.relative(root, target)
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel))
}

export type Limiter = <T>(fn: () => Promise<T>) => Promise<T>

/** Borne le nombre d'accès simultanés, pour ne pas saturer le NAS. */
export function limiter(max: number): Limiter {
  let active = 0
  const waiting: (() => void)[] = []
  return async (fn) => {
    if (active >= max) await new Promise<void>((r) => waiting.push(r))
    else active++
    try {
      return await fn()
    } finally {
      const next = waiting.shift()
      if (next) next()
      else active--
    }
  }
}

/** Accepte smb://nas/partage sous Windows et retire les séparateurs finaux. */
export function normalizeFolder(input: string): string {
  let p = input.trim().replace(/^"(.*)"$/, '$1')
  if (!p) return ''
  if (process.platform === 'win32') p = p.replace(/^smb:\/\//i, '\\\\')
  if (!path.isAbsolute(p)) return p
  p = path.normalize(p)
  return p.length > path.parse(p).root.length ? p.replace(/[\\/]+$/, '') : p
}

export function describeError(e: unknown): string {
  const code = (e as NodeJS.ErrnoException)?.code
  switch (code) {
    case 'ENOENT':
      return 'Dossier ou fichier introuvable. Vérifiez le chemin et que le NAS est allumé.'
    case 'EACCES':
    case 'EPERM':
      return 'Accès refusé. Vérifiez vos droits sur le partage du NAS.'
    case 'EEXIST':
      return 'Une playlist porte déjà ce nom.'
    case 'ENOTDIR':
      return "Ce chemin n'est pas un dossier."
    case 'ENOSPC':
      return "Il n'y a plus d'espace libre sur le NAS."
    case 'UNKNOWN':
    case 'ENETUNREACH':
    case 'EHOSTUNREACH':
    case 'EHOSTDOWN':
    case 'ETIMEDOUT':
      return "Le NAS ne répond pas, ou refuse vos identifiants. Ouvrez d'abord le partage dans l'explorateur de fichiers."
    default:
      return e instanceof Error ? e.message : String(e)
  }
}
