import fs from 'node:fs'
import path from 'node:path'

/** Anciens noms de l'application, du plus récent au plus ancien. */
const OLD_NAMES = ['M3U8 Creator For MiiW', 'M3U8 Creator']

/**
 * Reprend les réglages de l'application d'avant son renommage. À appeler avant le démarrage
 * d'Electron : « Local State » contient la clé qui déchiffre le mot de passe NAS.
 */
export function migrateProfile(userData: string): void {
  if (fs.existsSync(path.join(userData, 'settings.json'))) return
  const old = OLD_NAMES.map((n) => path.join(path.dirname(userData), n)).find((d) => fs.existsSync(path.join(d, 'settings.json')))
  if (!old) return
  fs.mkdirSync(userData, { recursive: true })
  // settings.json en dernier : sa présence marque la reprise comme faite.
  for (const name of ['Local State', 'Local Storage', 'metadata.json', 'settings.json']) {
    try {
      fs.cpSync(path.join(old, name), path.join(userData, name), { recursive: true })
    } catch (e) {
      console.error('reprise', name, e)
    }
  }
}
