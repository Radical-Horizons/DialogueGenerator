/**
 * Recherche d'une scène (story 15.4) : requête tirée de la fiche, sélection jointe, compte, raisons.
 */
import { describe, expect, it } from 'vitest'
import { countContextFiches } from '../hooks/useSceneReplyEstimate'
import type { SceneGddSearch, SelectedElement, SelectionReason } from '../types/sceneSearch'
import { chosenReason, sceneGddSearch, searchModeLabel, withSceneGddSearch } from './sceneSearch'
import { buildSceneSearchRequest, hasSearchMatter, openingReplies } from './sceneSearchRequest'
import { buildSceneGeneration, type SceneSheet } from './sceneSheet'

const SHEET: SceneSheet = {
  npcs: [{ name: "Grish T'vok", entryId: 'g' }],
  pc: { name: 'Uresaïr', entryId: 'u' },
  place: { name: 'La Forge', entryId: 'f' },
  linkedEntries: [{ category: 'items', name: 'Marteau', mode: 'full', entryId: 'm' }],
  brief: "@Grish T'vok répare.",
  tones: ['Grave', 'Tendu'],
}

const element = (reason: SelectionReason, patch: Partial<SelectedElement> = {}): SelectedElement => ({
  id: `id-${reason}`,
  mode: 'excerpt',
  section_filters: { include: ['a'], exclude: [], reason: null },
  justification: { reason, proof: null },
  sections: [{ path: 'a', title: 'A', added: false }],
  sections_chosen: false,
  ...patch,
})

const SEARCH: SceneGddSearch = {
  elements: {
    characters: { "Grish T'vok": element('hint_explicit') },
    species: { Moribandons: element('mentioned_explicitly') },
    flags: {
      Flag_1: element('related_to_selection', {
        justification: { reason: 'related_to_selection', proof: 'Le groupe a rencontré Grish T’vok.' },
      }),
    },
  },
  searchedAt: '2026-12-24T10:00:00.000Z',
  costEur: 0.01,
  start: { npcs: [], pc: null, place: null, tones: [], brief: 'x' },
}

const generationOf = (sheet: SceneSheet) => buildSceneGeneration({ sheet, nodes: [], parentNodeId: null, characters: [] })

const reply = (id: string, line: string, nextNode?: string) => ({ id, speaker: 'Grish', line, nextNode, choices: [] })
const NODES = [1, 2, 3, 4, 5, 6].map((n) => reply(n === 1 ? 'START' : `n${n}`, `Ligne ${n}`, n < 6 ? `n${n + 1}` : undefined))

describe('requête de recherche', () => {
  it('titre, distribution, lieu, tons, brief ; fiches de l’auteur imposées ; taille visée bornée', () => {
    const request = buildSceneSearchRequest({ sheet: SHEET, title: 'Le forgeron', nodes: NODES, searchId: 's1', dialogueId: 'd' })
    expect(request).toEqual({
      user_instructions:
        "Scène : Le forgeron\nPNJ : Grish T'vok\nPJ : Uresaïr\nLieu : La Forge\nTons : Grave, Tendu\nBrief : Grish T'vok répare.",
      hints: { characters: ["Grish T'vok", 'Uresaïr'], locations: ['La Forge'], items: ['Marteau'] },
      max_tokens_target: 15000,
      search_id: 's1',
      dialogue_id: 'd',
    })
    const tight = buildSceneSearchRequest({
      sheet: { ...SHEET, contextBudget: 10000 }, title: '', nodes: [], searchId: 's', dialogueId: 'd',
    })
    expect(tight.max_tokens_target).toBe(10000)
    const wide = buildSceneSearchRequest({
      sheet: { ...SHEET, contextBudget: 80000 }, title: '', nodes: [], searchId: 's', dialogueId: 'd',
    })
    expect(wide.max_tokens_target).toBe(15000)
  })

  it('sans brief : les cinq premières répliques ; un lieu sans fiche n’est pas imposé', () => {
    const sheet = { ...SHEET, brief: '  ', place: { name: 'Une ruelle', entryId: null } }
    const request = buildSceneSearchRequest({ sheet, title: '', nodes: NODES, searchId: 's', dialogueId: 'd' })
    expect(request.user_instructions).toContain('Premières répliques :\nGrish : Ligne 1')
    expect(request.user_instructions).toContain('Grish : Ligne 5')
    expect(request.user_instructions).not.toContain('Ligne 6')
    expect(request.hints).not.toHaveProperty('locations')
  })

  it('ni brief ni réplique : rien à chercher', () => {
    const empty = { ...SHEET, brief: '' }
    expect(openingReplies([])).toEqual([])
    expect(hasSearchMatter(empty, [reply('START', ' ')])).toBe(false)
    expect(hasSearchMatter(empty, NODES)).toBe(true)
    expect(hasSearchMatter(SHEET, [])).toBe(true)
  })
})

describe('sélection jointe aux appels', () => {
  it('sans recherche, ou après « Effacer » : contexte identique, sans clé', () => {
    const plain = JSON.stringify(generationOf(SHEET))
    expect(plain).not.toContain('gdd_search')
    const erased = withSceneGddSearch(withSceneGddSearch(SHEET, SEARCH), null)
    expect(erased).toEqual(SHEET)
    expect(JSON.stringify(generationOf(erased))).toBe(plain)
  })

  it('avec recherche : rien d’autre ne change, l’affichage reste au front', () => {
    const plain = generationOf(SHEET).contextSelections
    const { gdd_search, ...rest } = generationOf(withSceneGddSearch(SHEET, SEARCH)).contextSelections
    expect(rest).toEqual(plain)
    expect(gdd_search?.selected_elements.species.Moribandons).toEqual({
      id: 'id-mentioned_explicitly',
      mode: 'excerpt',
      section_filters: { include: ['a'], exclude: [], reason: null },
      justification: { reason: 'mentioned_explicitly', proof: null },
    })
  })

  it('compte : fiches choisies en plus, ni l’imposée retirée, ni celle que l’auteur a ajoutée depuis', () => {
    const count = (sheet: SceneSheet) => countContextFiches(generationOf(sheet).contextSelections)
    const searched = withSceneGddSearch(SHEET, SEARCH)
    expect(count(searched)).toBe(count(SHEET) + 2)
    const added = {
      ...searched,
      linkedEntries: [
        ...SHEET.linkedEntries,
        { category: 'species' as const, name: 'moribandons', mode: 'full' as const, entryId: null },
      ],
    }
    expect(count(added)).toBe(count(searched))
  })

  it('une recherche illisible dans la fiche ne compte pas', () => {
    expect(sceneGddSearch({ ...SHEET, gddSearch: 'x' as never })).toBeNull()
    expect(sceneGddSearch({ ...SHEET, gddSearch: {} as never })).toBeNull()
  })
})

describe('raison d’une fiche choisie', () => {
  it('type et raison accordés, fiche citée par le passage nommée', () => {
    const { species, flags } = SEARCH.elements
    expect(chosenReason(SEARCH, 'species', species.Moribandons)).toBe('Espèce · Citée dans le brief')
    expect(chosenReason(SEARCH, 'flags', flags.Flag_1)).toBe("Flag · Lié à Grish T'vok")
    expect(chosenReason(SEARCH, 'communities', element('deduction'))).toBe('Communauté · Déduite de la scène')
    expect(chosenReason(SEARCH, 'items', element('related_to_selection'))).toBe(
      'Objet · Lié à une autre fiche de la scène',
    )
    const noBrief = { ...SEARCH, start: { ...SEARCH.start, brief: '' } }
    expect(chosenReason(noBrief, 'items', element('mentioned_explicitly'))).toBe(
      'Objet · Cité dans les premières répliques',
    )
  })

  it('étiquette de mode', () => {
    expect(searchModeLabel(element('deduction'))).toBe('EXTRAIT')
    expect(searchModeLabel(element('deduction', { sections_chosen: true }))).toBe('SECTIONS')
    expect(searchModeLabel(element('deduction', { mode: 'full', section_filters: null }))).toBe('COMPLET')
  })
})
