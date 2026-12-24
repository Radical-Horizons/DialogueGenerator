/**
 * Choix de l'auteur sur les fiches d'une scène (story 15.5) : COMPLET, gardées, écartées, relance,
 * bilan, effacement. Une ligne de la matrice par cas.
 */
import { describe, expect, it } from 'vitest'
import type { SceneGddSearch, SelectedElement } from '../types/sceneSearch'
import {
  cleanFicheChoices,
  dropFiche,
  isFullFiche,
  joinedFiches,
  joinedReason,
  keepFiche,
  listFiches,
  lostFiches,
  removeLostFiche,
  restoreFiche,
  sceneDroppedFiches,
  sceneKeptFiches,
  sentSceneFiches,
  setFullFiche,
  unkeepFiche,
  withNewSearch,
  withoutSearch,
} from './sceneFicheChoices'
import { withSceneGddSearch } from './sceneSearch'
import { buildSceneSearchRequest } from './sceneSearchRequest'
import { addMentionedEntry, buildSceneGeneration, removeLinkedEntry, setLinkedEntryMode, type SceneSheet } from './sceneSheet'

const element = (id: string, patch: Partial<SelectedElement> = {}): SelectedElement => ({
  id,
  mode: 'excerpt',
  section_filters: { include: [`sections.${id}`], exclude: [], reason: null },
  justification: { reason: 'deduction', proof: null },
  sections: [{ path: `sections.${id}`, title: id, added: true }],
  sections_chosen: true,
  ...patch,
})
const imposed = (id: string) => element(id, { justification: { reason: 'hint_explicit', proof: null } })

const START = { npcs: [], pc: null, place: null, tones: [], brief: 'x' }
const search = (elements: SceneGddSearch['elements']): SceneGddSearch => ({
  elements,
  searchedAt: '2026-12-24T10:00:00.000Z',
  costEur: 0.01,
  start: START,
})

const BARE: SceneSheet = {
  npcs: [{ name: 'Grish', entryId: 'grish' }],
  pc: { name: 'Uresaïr', entryId: 'ures' },
  place: { name: 'La Forge', entryId: 'forge' },
  linkedEntries: [],
  brief: 'x',
}
const MORI = element('mori', { justification: { reason: 'related_to_selection', proof: 'Grish les répare' } })
const FIRST = search({
  characters: { Grish: imposed('grish') },
  species: { Moribandons: MORI },
  communities: { Artisans: element('arti') },
  game_systems: { Réputation: element('repu', { mode: 'full', section_filters: null }) },
})
const SEARCHED = withSceneGddSearch(BARE, FIRST)

const names = (elements: SceneGddSearch['elements']) => listFiches(elements).map((fiche) => fiche.name)
const generated = (sheet: SceneSheet) =>
  buildSceneGeneration({ sheet, nodes: [], parentNodeId: null, characters: [] }).contextSelections
const requested = (sheet: SceneSheet) =>
  buildSceneSearchRequest({ sheet, title: '', nodes: [], searchId: 's', dialogueId: 'd' })

describe('COMPLET', () => {
  it('part par id, sections gardées pour le retour, id avec ou sans tirets', () => {
    const full = setFullFiche(SEARCHED, 'MO-RI', true)
    expect(isFullFiche(full, 'mori')).toBe(true)
    expect(generated(full).gdd_search).toMatchObject({
      full_ids: ['MO-RI'],
      selected_elements: { species: { Moribandons: { section_filters: MORI.section_filters } } },
    })
    expect(setFullFiche(full, 'mori', false)).toEqual(SEARCHED)
  })

  it('sans aucun réglage, l’envoi reste celui de la recherche seule', () => {
    expect(Object.keys(generated(SEARCHED).gdd_search ?? {})).toEqual(['selected_elements'])
    expect(generated(BARE)).not.toHaveProperty('gdd_search')
  })

  it('après une relance : toujours entière, sections de la dernière recherche en mémoire', () => {
    const full = setFullFiche(setFullFiche(SEARCHED, 'mori', true), 'grish', true)
    const other = element('mori', { sections: [] })
    const again = withNewSearch(full, search({ characters: { Grish: imposed('grish') }, species: { Moribandons: other } }))
    expect(isFullFiche(again, 'mori') && isFullFiche(again, 'grish')).toBe(true)
    expect(again.gddSearch?.elements.species.Moribandons).toEqual(other)
  })

  it('fiche liée après la recherche et montrée COMPLET : reste COMPLET après la relance', () => {
    const linked = {
      ...SEARCHED,
      linkedEntries: [
        { category: 'items', name: 'Marteau', mode: 'full' as const, entryId: null },
        { category: 'items', name: 'Lame', mode: 'excerpt' as const, entryId: 'lame' },
      ],
    }
    const again = withNewSearch(linked, search({ items: { Marteau: imposed('marteau'), Lame: imposed('lame') } }))
    expect(again.gddFull).toEqual(['marteau'])
    const back = setFullFiche(again, 'marteau', false)
    const third = withNewSearch(back, search({ items: { Marteau: imposed('marteau') } }))
    expect(third.gddFull).toBeUndefined()
  })

  it('première recherche : les fiches liées partent en extrait', () => {
    const linked = { ...BARE, linkedEntries: [{ category: 'items', name: 'Marteau', mode: 'full' as const, entryId: 'm' }] }
    expect(withNewSearch(linked, search({ items: { Marteau: imposed('m') } })).gddFull).toBeUndefined()
  })
})

describe('COMPLET ne survit pas à sa fiche', () => {
  it('gardée en COMPLET, liée, passée en extrait, puis cherchée : en extrait', () => {
    const alone = withoutSearch(setFullFiche(keepFiche(SEARCHED, 'mori'), 'mori', true))
    expect(alone.gddFull).toEqual(['mori'])
    const linked = cleanFicheChoices(addMentionedEntry(alone, 'species', 'Moribandons', 'mori'))
    expect(linked).not.toHaveProperty('gddFull')
    const excerpt = cleanFicheChoices(setLinkedEntryMode(linked, 'species', 'Moribandons', 'excerpt'))
    const found = withNewSearch(excerpt, search({ species: { Moribandons: imposed('mori') } }))
    expect(generated(found).gdd_search).not.toHaveProperty('full_ids')
  })

  it.each([
    ['id de la fiche liée', 'marteau', undefined],
    ['id de la recherche', null, undefined],
    ['id de l’aperçu', null, 'marteau'],
  ])('retirer une fiche liée oublie son COMPLET (%s)', (_, entryId, ficheId) => {
    const linked = { ...BARE, linkedEntries: [{ category: 'items', name: 'Marteau', mode: 'full' as const, entryId }] }
    const full = setFullFiche(withSceneGddSearch(linked, search(ficheId ? {} : { items: { Marteau: imposed('marteau') } })), 'marteau', true)
    const removed = removeLinkedEntry(full, 'items', 'Marteau', ficheId)
    expect(removed.linkedEntries).toEqual([])
    const again = withNewSearch(removed, search({ items: { Marteau: element('marteau') } }))
    expect(generated(again).gdd_search).not.toHaveProperty('full_ids')
  })
})

describe('garder', () => {
  const kept = keepFiche(SEARCHED, 'mori')

  it('quitte la recherche avec ses sections et sa raison figée ; toujours envoyée', () => {
    expect(kept.gddSearch?.elements).not.toHaveProperty('species')
    expect(sceneKeptFiches(kept).species.Moribandons).toEqual({ ...MORI, reasonLabel: 'Espèce · Liée à Grish' })
    expect(generated(kept).gdd_search?.selected_elements.species.Moribandons.id).toBe('mori')
    expect(generated(kept).gdd_search).not.toHaveProperty('searched')
  })

  it('relance : imposée par son id, puis même élément si le modèle ne la choisit pas ou la rend autrement', () => {
    expect(requested(kept).hints).toMatchObject({ species: ['mori'], characters: ['Grish', 'Uresaïr'] })
    expect(requested(kept).hints_mode).toEqual({ mori: 'full' })
    const results: SceneGddSearch['elements'][] = [{}, { species: { Moribandons: imposed('mori') } }]
    for (const elements of results) {
      const again = withNewSearch(kept, search(elements))
      expect(joinedFiches(again).species.Moribandons.sections).toEqual(MORI.sections)
      expect(joinedReason(again, 'species', sceneKeptFiches(again).species.Moribandons)).toBe('Espèce · Liée à Grish')
      expect(again.gddSearch?.elements).toEqual({})
    }
  })

  it('ne plus garder : reste jusqu’à la recherche suivante ; sans recherche, part avec son COMPLET', () => {
    const undone = unkeepFiche(kept, 'mori')
    expect(undone.gddKept).toBeUndefined()
    expect(names(undone.gddSearch?.elements ?? {})).toContain('Moribandons')
    expect(withNewSearch(undone, search({})).gddSearch?.changes?.removed).toContain('Moribandons')
    const alone = withoutSearch(setFullFiche(kept, 'mori', true))
    expect(unkeepFiche(alone, 'mori')).toEqual(BARE)
  })

  it('lâchée pendant la relance qui l’imposait : garde sa raison et ses sections, hors bilan', () => {
    const undone = unkeepFiche(kept, 'mori')
    const again = withNewSearch(undone, search({ species: { Moribandons: imposed('MO-RI') } }))
    const { Moribandons } = again.gddSearch?.elements.species ?? {}
    expect(Moribandons).toEqual({ ...MORI, reasonLabel: 'Espèce · Liée à Grish' })
    expect(again.gddSearch?.changes).toEqual({ added: [], removed: ['Artisans', 'Réputation'] })

    // Tenue par l'auteur, elle reste imposée.
    const linked = addMentionedEntry(undone, 'species', 'Moribandons', 'mori')
    const posed = withNewSearch(linked, search({ species: { Moribandons: imposed('mori') } }))
    expect(posed.gddSearch?.elements.species.Moribandons.justification.reason).toBe('hint_explicit')
  })

  it('règle du jeu gardée, recherche effacée : toujours envoyée, comme gardée seule', () => {
    const erased = withoutSearch(keepFiche(SEARCHED, 'repu'))
    expect(erased.gddSearch).toBeUndefined()
    const { gdd_search, ...rest } = generated(erased)
    expect(gdd_search?.searched).toBe(false)
    expect(Object.keys(gdd_search?.selected_elements ?? {})).toEqual(['game_systems'])
    expect(rest).toEqual(generated(BARE))
  })
})

describe('écarter et remettre', () => {
  it('ni envoyée, ni gardée, ni COMPLET ; exclue de la relance, retirée d’un résultat qui la porte', () => {
    const dropped = dropFiche(setFullFiche(keepFiche(SEARCHED, 'arti'), 'arti', true), 'arti')
    expect(names(sceneDroppedFiches(dropped))).toEqual(['Artisans'])
    expect(dropped.gddKept).toBeUndefined()
    expect(dropped.gddFull).toBeUndefined()
    expect(generated(dropped).gdd_search?.selected_elements).not.toHaveProperty('communities')
    expect(requested(dropped).exclude).toEqual(['arti'])
    expect(withNewSearch(dropped, FIRST).gddSearch?.elements).not.toHaveProperty('communities')
  })

  it('remise : gardée, avec ses sections et sa raison', () => {
    const restored = restoreFiche(dropFiche(SEARCHED, 'arti'), 'arti')
    expect(restored.gddDropped).toBeUndefined()
    expect(sceneKeptFiches(restored).communities.Artisans).toEqual({
      ...element('arti'),
      reasonLabel: 'Communauté · Déduite de la scène',
    })
  })

  it('seulement écartée, sans recherche : rien n’est joint au contexte', () => {
    const erased = withoutSearch(dropFiche(SEARCHED, 'arti'))
    expect(sentSceneFiches(erased)).toBeNull()
    expect(names(sceneDroppedFiches(erased))).toEqual(['Artisans'])
  })
})

describe('conflit', () => {
  const choices = dropFiche(keepFiche(SEARCHED, 'mori'), 'arti')

  it.each([
    ['liée à la main', { linkedEntries: [{ category: 'communities', name: 'artisans', mode: 'full' as const, entryId: null }] }],
    ['liée par id sous un autre nom', { linkedEntries: [{ category: 'communities', name: 'Autre', mode: 'full' as const, entryId: 'arti' }] }],
  ])('fiche écartée %s : quitte ÉCARTÉES, n’est plus exclue', (_, patch) => {
    const clean = cleanFicheChoices({ ...choices, ...patch })
    expect(clean.gddDropped).toBeUndefined()
    expect(names(sceneKeptFiches(clean))).toEqual(['Moribandons'])
    expect(requested(clean)).not.toHaveProperty('exclude')
    // Même sans nettoyage, la requête n'est jamais refusée.
    expect(requested({ ...choices, ...patch }).hints.communities).toHaveLength(1)
  })

  it('devenue PNJ, PJ ou lieu : idem ; homonyme d’un autre id ou lieu libre : le choix reste', () => {
    const with_ = (type: string, id: string, name: string): SceneSheet => ({
      ...BARE,
      gddDropped: { [type]: { [name]: element(id) } },
    })
    expect(cleanFicheChoices({ ...with_('characters', 'v', 'Voknir'), npcs: [{ name: 'Voknir', entryId: 'v' }] }).gddDropped).toBeUndefined()
    expect(cleanFicheChoices({ ...with_('characters', 'v', 'Voknir'), pc: { name: 'Voknir', entryId: 'v' } }).gddDropped).toBeUndefined()
    expect(cleanFicheChoices({ ...with_('locations', 'q', 'Quai'), place: { name: 'Quai', entryId: 'q' } }).gddDropped).toBeUndefined()
    expect(cleanFicheChoices({ ...with_('locations', 'q', 'Quai'), place: { name: 'Quai', entryId: null } }).gddDropped).toBeDefined()
    expect(cleanFicheChoices({ ...with_('characters', 'v', 'Voknir'), npcs: [{ name: 'Voknir', entryId: 'w' }] }).gddDropped).toBeDefined()
  })

  it('homonymes : chacun garde son id et son nom', () => {
    const twins = withSceneGddSearch(BARE, search({
      characters: { a1: element('a1', { name: 'Veilleur' }), b2: element('b2', { name: 'Veilleur' }) },
    }))
    const both = keepFiche(keepFiche(twins, 'a1'), 'b2')
    expect(names(sceneKeptFiches(both))).toEqual(['Veilleur', 'Veilleur'])
    expect(listFiches(sceneKeptFiches(both)).map(({ element: { id } }) => id).sort()).toEqual(['a1', 'b2'])
    expect(names(sceneDroppedFiches(dropFiche(both, 'b2')))).toEqual(['Veilleur'])
  })
})

describe('bilan', () => {
  it('deux fiches ajoutées, une partie ; gardées, écartées et fiches de l’auteur hors compte', () => {
    const settled = dropFiche(keepFiche(SEARCHED, 'mori'), 'arti')
    const linked: SceneSheet = {
      ...settled,
      linkedEntries: [{ category: 'items', name: 'Marteau', mode: 'full', entryId: 'm' }],
    }
    const again = withNewSearch(linked, search({
      communities: { Kurgarru: element('kur'), Artisans: element('arti') },
      locations: { Bastions: element('bas') },
      species: { Moribandons: imposed('mori') },
      items: { Marteau: imposed('m') },
    }))
    expect(again.gddSearch?.changes).toEqual({ added: ['Kurgarru', 'Bastions'], removed: ['Réputation'] })
  })

  it('aucun écart : listes vides ; ni bilan à la première recherche, ni après un effacement', () => {
    expect(withNewSearch(SEARCHED, FIRST).gddSearch?.changes).toEqual({ added: [], removed: [] })
    expect(withNewSearch(BARE, FIRST).gddSearch).not.toHaveProperty('changes')
    expect(withNewSearch(withoutSearch(SEARCHED), FIRST).gddSearch).not.toHaveProperty('changes')
  })
})

describe('effacer', () => {
  it('oublie COMPLET sauf sur les gardées ; gardées et écartées restent', () => {
    const settled = dropFiche(keepFiche(SEARCHED, 'mori'), 'arti')
    const erased = withoutSearch(setFullFiche(setFullFiche(settled, 'grish', true), 'mori', true))
    expect(erased.gddFull).toEqual(['mori'])
    expect(names(sceneKeptFiches(erased))).toEqual(['Moribandons'])
    expect(names(sceneDroppedFiches(erased))).toEqual(['Artisans'])
  })

  it('sans aucun choix : la fiche d’avant la recherche', () => {
    expect(withoutSearch(setFullFiche(SEARCHED, 'grish', true))).toEqual(BARE)
  })
})

it('champs illisibles dans la fiche : ignorés', () => {
  const broken = { ...BARE, gddKept: { species: { X: null }, flags: 'x' }, gddDropped: 'x', gddFull: { a: 1 } } as never
  expect(sentSceneFiches(broken)).toBeNull()
  expect(sceneDroppedFiches(broken)).toEqual({})
  expect(isFullFiche(broken, 'a')).toBe(false)
  expect(cleanFicheChoices(broken)).not.toHaveProperty('gddKept')
})

describe('fiches introuvables (story 15.6)', () => {
  const missing = new Set(['mori', 'grish', 'repu'])

  it('choisies et gardées ; ni l’imposée, ni celle que l’auteur tient', () => {
    const sheet = keepFiche(SEARCHED, 'repu')
    expect(lostFiches(sheet, missing).map(({ name }) => name)).toEqual(['Réputation', 'Moribandons'])
    const linked = addMentionedEntry(sheet, 'species', 'Moribandons', 'mori')
    expect(lostFiches(linked, missing).map(({ name }) => name)).toEqual(['Réputation'])
    expect(lostFiches(sheet, new Set())).toEqual([])
  })

  it('retirer : hors de la recherche et des gardées, COMPLET oublié, jamais écartée', () => {
    const sheet = setFullFiche(keepFiche(SEARCHED, 'mori'), 'mori', true)
    const removed = removeLostFiche(sheet, 'mori')
    expect(names(joinedFiches(removed))).toEqual(['Grish', 'Artisans', 'Réputation'])
    expect(removed).not.toHaveProperty('gddKept')
    expect(removed).not.toHaveProperty('gddFull')
    expect(removed).not.toHaveProperty('gddDropped')
  })

  it('relance : la gardée introuvable part des gardées ; revenue dans le GDD, elle reste choisie', () => {
    const sheet = keepFiche(SEARCHED, 'mori')
    const gone = withNewSearch(sheet, search({ communities: { Artisans: element('arti') } }), ['mori'])
    expect(names(joinedFiches(gone))).toEqual(['Artisans'])
    expect(gone).not.toHaveProperty('gddKept')
    const back = withNewSearch(sheet, search({ species: { Moribandons: MORI } }), ['mori'])
    expect(back).not.toHaveProperty('gddKept')
    expect(names(joinedFiches(back))).toEqual(['Moribandons'])
  })
})
