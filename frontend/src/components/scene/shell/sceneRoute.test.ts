import { describe, expect, it } from 'vitest'
import type { UnityDialogueMetadata } from '../../../types/api'
import { buildSceneHref, isSameScene, readSceneLocation, sortScenesForBinder } from './sceneRoute'

const meta = (filename: string, modified_time: string, title?: string): UnityDialogueMetadata => ({
  filename,
  file_path: '',
  size_bytes: 0,
  modified_time,
  title,
})

describe('sceneRoute (story 20.5)', () => {
  it.each([
    ['scene=forgeron&vue=graphe', 'forgeron', 'graphe', false],
    ['scene=forgeron', 'forgeron', 'graphe', true],
    ['scene=forgeron&vue=inconnue', 'forgeron', 'graphe', true],
    ['scene=forgeron&vue=script', 'forgeron', 'script', false],
    // Jouer n'existe pas encore : ramené au graphe.
    ['scene=forgeron&vue=jouer', 'forgeron', 'graphe', true],
    ['scene=forgeron.json&vue=graphe', 'forgeron', 'graphe', false],
    ['vue=graphe', null, 'graphe', false],
    ['scene=%20%20&vue=graphe', null, 'graphe', false],
  ])('lit « %s »', (search, sceneId, view, viewCorrected) => {
    expect(readSceneLocation(new URLSearchParams(search))).toEqual({ sceneId, view, viewCorrected })
  })

  it('construit l’adresse d’une scène depuis un nom de fichier', () => {
    expect(buildSceneHref('rencontre_forgeron.json')).toBe('/scene?scene=rencontre_forgeron&vue=graphe')
    expect(buildSceneHref('Été & ombre')).toBe('/scene?scene=%C3%89t%C3%A9+%26+ombre&vue=graphe')
  })

  it('range le classeur du plus récent au plus ancien, puis par titre', () => {
    const sorted = sortScenesForBinder([
      meta('b.json', '2026-11-01T10:00:00', 'Beta'),
      meta('c.json', '2026-12-01T10:00:00', 'Gamma'),
      meta('a.json', '2026-11-01T10:00:00', 'Alpha'),
    ])
    expect(sorted.map((s) => s.filename)).toEqual(['c.json', 'a.json', 'b.json'])
  })

  it('reconnaît la scène ouverte, extension et casse comprises', () => {
    expect(isSameScene('Forgeron.json', 'forgeron')).toBe(true)
    expect(isSameScene('forgeron.json', 'autre')).toBe(false)
    expect(isSameScene('forgeron.json', null)).toBe(false)
  })
})
