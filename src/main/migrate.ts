import fs from 'node:fs'
import path from 'node:path'

const OLD_NAME = 'M3U8 Creator'

/**
 * Reprend les réglages de l'application d'avant son renommage. À appeler avant le démarrage
 * d'Electron : « Local State » contient la clé qui déchiffre le mot de passe NAS.
 */
export function migrateProfile(userData: string): void {
  const old = path.join(path.dirname(userData), OLD_NAME)
  if (path.basename(userData) === OLD_NAME) return
  if (fs.existsSync(path.join(userData, 'settings.json')) || !fs.existsSync(path.join(old, 'settings.json'))) return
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
