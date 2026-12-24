import { afterEach, expect, it } from 'vitest'
import { describeError } from '../src/main/fsutil'
import { clean } from '../src/main/settings'
import { defaultLanguage, setLanguage, tr } from '../src/shared/i18n'
import { invalidName } from '../src/shared/util'

afterEach(() => setLanguage('fr'))

it('traduit les textes, erreurs comprises, et accorde les pluriels', () => {
  setLanguage('en')
  expect(describeError({ code: 'EEXIST' })).toBe('A playlist with this name already exists.')
  expect(invalidName('')).toBe('Give the playlist a name.')
  expect([0, 1, 2].map(tr.trackCount)).toEqual(['0 tracks', '1 track', '2 tracks'])
  setLanguage('fr')
  expect([0, 1, 2].map(tr.trackCount)).toEqual(['0 titre', '1 titre', '2 titres'])
  expect(tr.missing(1)).toBe('1 morceau introuvable : conservé dans la playlist.')
})
it('choisit la langue du système par défaut', () => {
  expect(['fr', 'fr-CA', 'en-US', 'de'].map(defaultLanguage)).toEqual(['fr', 'fr', 'en', 'en'])
  expect(clean({ language: 'xx' as 'fr' }).language).toBe('fr')
})
