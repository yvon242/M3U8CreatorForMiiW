/** Déplace les éléments `ids` avant la position `index` (exprimée dans la liste d'origine). */
export function moveItems<T extends { id: string }>(items: T[], ids: Set<string>, index: number): T[] {
  const moved = items.filter((i) => ids.has(i.id))
  const before = items.slice(0, index).filter((i) => !ids.has(i.id))
  const after = items.slice(index).filter((i) => !ids.has(i.id))
  return [...before, ...moved, ...after]
}

export function formatTime(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds)) return '–:––'
  const s = Math.round(seconds)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

export function fold(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

/** Renvoie un message d'erreur si le nom ne convient pas à un fichier sur partage SMB. */
export function invalidName(name: string): string | null {
  const n = name.trim()
  if (!n) return 'Donnez un nom à la playlist.'
  if (/[<>:"/\\|?*\u0000-\u001f]/.test(n)) return 'Le nom ne peut pas contenir < > : " / \\ | ? *'
  if (/^\.|\.$/.test(n)) return 'Le nom ne peut pas commencer ou finir par un point.'
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n)) return 'Ce nom est réservé par Windows.'
  if (n.length > 120) return 'Le nom est trop long.'
  return null
}
