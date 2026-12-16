import { describe, expect, it } from 'vitest'
import type { SceneSheet } from './sceneSheet'
import {
  applyTemplateToScene,
  buildSceneTemplateConfiguration,
  isSceneSheetFilled,
  locateGeneratorPlace,
  type SceneTemplateCatalogs,
} from './sceneTemplate'

const CATALOGS: SceneTemplateCatalogs = {
  characters: [
    { name: "Grish T'vok", data: { notion_page_id: 'p-grish' } },
    { name: 'Korga', data: { notion_page_id: 'p-korga' } },
    { name: 'Vethraak', data: { notion_page_id: 'p-veth' } },
    { name: 'Maro', data: {} },
  ],
  locations: [{ name: 'La Forge', data: { notion_page_id: 'p-forge' } }],
  items: [{ name: 'Marteau', data: {} }],
  species: [],
  communities: [],
}

const SHEET: SceneSheet = {
  npcs: [
    { name: "Grish T'vok", entryId: 'p-grish' },
    { name: 'Korga', entryId: 'p-korga' },
  ],
  pc: { name: 'Vethraak', entryId: 'p-veth' },
  place: { name: 'La Forge', entryId: 'p-forge' },
  brief: 'Un marché avec @Maro.',
  linkedEntries: [
    { category: 'items', name: 'Marteau', mode: 'excerpt', entryId: null },
    { category: 'characters', name: 'Maro', mode: 'full', entryId: null },
    { category: 'chapters', name: 'Chapitre 1', entryId: null },
  ],
  tones: ['tension'],
  authorProfileId: 'voix-1',
}

const EMPTY: SceneSheet = { npcs: [], pc: null, place: null, brief: '', linkedEntries: [] }

const LOCATION = { region: 'Les Fonderies', subLocation: 'La Forge' }

const configuration = () =>
  buildSceneTemplateConfiguration(SHEET, { location: LOCATION, placeIsEntry: true })

describe('fiche → template', () => {
  it('garde distribution, lieu, brief et fiches liées ; ni tons, ni profil, ni modèle', () => {
    const result = configuration()

    expect(result).toMatchObject({
      characters: ['Vethraak', "Grish T'vok", 'Korga'],
      locations: ['La Forge'],
      region: 'Les Fonderies',
      subLocation: 'La Forge',
      instructions: 'Un marché avec @Maro.',
    })
    expect(result.contextSelections).toMatchObject({
      characters_full: ['Maro', "Grish T'vok", 'Korga'],
      characters_excerpt: ['Vethraak'],
      locations_full: ['La Forge'],
      items_excerpt: ['Marteau'],
      chapters: ['Chapitre 1'],
    })
    expect(JSON.stringify(result)).not.toMatch(/tension|voix-1|llmModel/)
  })

  it('lieu libre : gardé sans région ni fiche de contexte', () => {
    const result = buildSceneTemplateConfiguration(
      { ...SHEET, place: { name: 'Sous un pont', entryId: null } },
      { placeIsEntry: false },
    )

    expect(result).toMatchObject({
      locations: ['Sous un pont'],
      region: '',
      subLocation: 'Sous un pont',
      selectedSubLocations: [],
    })
    expect(result.contextSelections?.locations_full).toEqual([])
    // Tel que le serveur le rend : le nom absent du GDD est retiré de `locations`.
    expect(applyTemplateToScene(EMPTY, { ...result, locations: [] }, CATALOGS).place).toEqual({
      name: 'Sous un pont',
      entryId: null,
    })
  })

  it('lieu du GDD sous aucune région : pas de sous-lieu inventé', () => {
    const result = buildSceneTemplateConfiguration(SHEET, {
      location: { region: '' },
      placeIsEntry: true,
    })

    expect(result).not.toHaveProperty('subLocation')
    expect(applyTemplateToScene(EMPTY, result, CATALOGS).place).toEqual(SHEET.place)
  })

  it('sans lieu : une fiche de lieu liée ne le devient pas', () => {
    const result = buildSceneTemplateConfiguration(
      {
        ...SHEET,
        place: null,
        linkedEntries: [{ category: 'locations', name: 'La Forge', mode: 'full', entryId: null }],
      },
      { placeIsEntry: false },
    )

    const applied = applyTemplateToScene(EMPTY, result, CATALOGS)

    expect(applied.place).toBeNull()
    expect(applied.linkedEntries.map((entry) => entry.name)).toEqual(['La Forge'])
  })
})

describe('template → fiche', () => {
  it('relit ce que la fiche avait gardé, sans toucher aux tons ni au profil', () => {
    const applied = applyTemplateToScene(
      { ...EMPTY, tones: ['humour'], authorProfileId: 'voix-2' },
      configuration(),
      CATALOGS,
    )

    expect(applied).toMatchObject({
      npcs: SHEET.npcs,
      pc: SHEET.pc,
      place: SHEET.place,
      brief: SHEET.brief,
      tones: ['humour'],
      authorProfileId: 'voix-2',
    })
    expect(applied.linkedEntries.map((entry) => [entry.category, entry.name, entry.mode])).toEqual([
      ['characters', 'Maro', 'full'],
      ['items', 'Marteau', 'excerpt'],
      ['chapters', 'Chapitre 1', undefined],
    ])
  })

  it('remplace : un template sans distribution vide la distribution et le lieu', () => {
    const applied = applyTemplateToScene(
      SHEET,
      {
        characters: [],
        locations: [],
        region: '',
        sceneType: 'Generic',
        instructions: 'Ton tendu.',
      },
      CATALOGS,
    )

    expect(applied).toMatchObject({
      npcs: [],
      pc: null,
      place: null,
      brief: 'Ton tendu.',
      linkedEntries: [],
      tones: ['tension'],
    })
  })

  it('une fiche vide n’appelle pas de confirmation', () => {
    expect(isSceneSheetFilled(EMPTY)).toBe(false)
    expect(isSceneSheetFilled({ ...EMPTY, brief: '  ' })).toBe(false)
    expect(isSceneSheetFilled({ ...EMPTY, brief: 'x' })).toBe(true)
  })
})

describe('lieu de la fiche rangé en région et sous-lieu (Enregistrer comme template)', () => {
  const regions = async () => ['Les Fonderies', 'Le Port']
  const children = async (region: string) => (region === 'Les Fonderies' ? ['La Forge'] : [])

  it.each([
    ['Le Port', { region: 'Le Port' }],
    ['La Forge', { region: 'Les Fonderies', subLocation: 'La Forge' }],
    ['Sous un pont', { region: '' }],
  ])('%s', async (place, expected) => {
    await expect(locateGeneratorPlace(place, regions, children)).resolves.toEqual(expected)
  })
})
