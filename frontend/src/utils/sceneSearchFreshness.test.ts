/** Recherche à refaire (story 15.6) : une cause par cas, retour, sans effet, recherche ancienne. */
import { describe, expect, it } from 'vitest'
import type { SceneGddSearch } from '../types/sceneSearch'
import { withSceneGddSearch } from './sceneSearch'
import { searchStaleReasons, staleSearchTitle } from './sceneSearchFreshness'
import { searchStartOf } from './sceneSearchRequest'
import type { SceneSheet } from './sceneSheet'

const SHEET: SceneSheet = {
  npcs: [
    { name: "Grish T'vok", entryId: 'aaaa-1' },
    { name: 'Un passant', entryId: null },
  ],
  pc: { name: 'Uresaïr', entryId: 'u' },
  place: { name: 'Caravane-atelier', entryId: 'c' },
  linkedEntries: [],
  brief: "@Grish T'vok répare  un souffle.",
  tones: ['Grave', 'Tendu'],
}

const searched = (start: unknown = searchStartOf(SHEET)): SceneSheet =>
  withSceneGddSearch(SHEET, { elements: {}, searchedAt: 'x', costEur: 0, start } as SceneGddSearch)
const reasons = (change: Partial<SceneSheet>, lost: string[] = []) =>
  searchStaleReasons({ ...searched(), ...change }, lost).map(({ label, text }) => `${label} ${text}`)

describe('searchStaleReasons', () => {
  it.each<[string, Partial<SceneSheet>, string]>([
    ['brief', { brief: 'Il refuse.' }, 'BRIEF modifié'],
    ['brief vidé', { brief: '' }, 'BRIEF modifié'],
    [
      'PNJ',
      { npcs: [{ name: 'Un passant', entryId: null }, { name: 'Kesh', entryId: 'k' }] },
      "PNJ Kesh ajouté, Grish T'vok retiré",
    ],
    ['PJ', { pc: { name: 'Valkazer', entryId: 'v' } }, 'PJ Valkazer au lieu de Uresaïr'],
    ['PJ retiré', { pc: null }, 'PJ Aucun, au lieu de Uresaïr'],
    ['lieu', { place: { name: 'Nécropole', entryId: 'n' } }, 'LIEU Nécropole au lieu de Caravane-atelier'],
    ['tons', { tones: ['Tendu', 'Tendre'] }, 'TONS Tendre ajouté, Grave retiré'],
  ])('%s : sa raison, seule', (_, change, expected) => {
    expect(reasons(change)).toEqual([expected])
  })

  it('lieu posé après une recherche sans lieu', () => {
    const start = { ...searchStartOf(SHEET), place: null }
    expect(searchStaleReasons(searched(start), [])).toEqual([
      { label: 'LIEU', short: 'lieu', text: 'Caravane-atelier, aucun à la recherche' },
    ])
  })

  it('rien de changé, ordre des listes, espaces, @, casse d’un nom libre, fiche renommée : aucune raison', () => {
    expect(reasons({})).toEqual([])
    expect(
      reasons({
        npcs: [
          { name: 'un  PASSANT', entryId: null },
          { name: 'Grish le Renommé', entryId: 'AAAA1' },
        ],
        tones: ['Tendu', 'Grave'],
        brief: " Grish T'vok répare un\nsouffle. ",
      }),
    ).toEqual([])
  })

  it('id d’un seul côté : comparé par nom', () => {
    expect(reasons({ pc: { name: 'uresair', entryId: null } })).toEqual([])
  })

  it('fiches liées, gardées, écartées, COMPLET : aucune raison', () => {
    expect(
      reasons({
        linkedEntries: [{ category: 'items', name: 'Marteau', mode: 'full', entryId: 'm' }],
        gddKept: { species: {} },
        gddDropped: { species: {} },
        gddFull: ['m'],
      }),
    ).toEqual([])
  })

  it.each([
    ['absent', undefined],
    ['nul', null],
    ['illisible', { npcs: 'x', pc: 3, place: {}, tones: [1], brief: null }],
  ])('départ %s : rien n’est comparé, sauf les fiches perdues', (_, start) => {
    const sheet = searched(start)
    if (start === undefined) delete (sheet.gddSearch as Partial<SceneGddSearch>).start
    expect(searchStaleReasons({ ...sheet, brief: 'Autre.', pc: null }, [])).toEqual([])
    expect(searchStaleReasons(sheet, ['Artisans'])).toHaveLength(1)
  })

  it('id de page qui n’est pas un texte : champ non comparé', () => {
    const start = {
      ...searchStartOf(SHEET),
      npcs: [{ name: 'Kesh', entryId: 3 }],
      pc: { name: 'X', entryId: 3 },
      place: { name: 'Y', entryId: {} },
    }
    expect(searchStaleReasons(searched(start), [])).toEqual([])
  })

  it('départ partiel : seuls ses champs lisibles comptent', () => {
    const sheet = { ...searched({ brief: 'Avant.' }), pc: null }
    expect(searchStaleReasons(sheet, []).map(({ label }) => label)).toEqual(['BRIEF'])
  })

  it('fiches perdues nommées, en dernier ; titre de la barre d’état', () => {
    const one = searchStaleReasons({ ...searched(), brief: 'Autre.', place: null }, ['Artisans'])
    expect(one.at(-1)).toMatchObject({ label: 'INTROUVABLE', text: 'Artisans' })
    expect(staleSearchTitle(one)).toBe('Recherche à refaire : brief, lieu, fiche introuvable')
    expect(reasons({}, ['Artisans', 'Moribandons'])).toEqual(['INTROUVABLES Artisans, Moribandons'])
  })

  it('sans recherche : rien à refaire', () => {
    expect(searchStaleReasons(SHEET, ['Artisans'])).toEqual([])
  })
})
