/** Ce que montre le détail d'un template : lieux et fiches liées, chacun une fois. */
import { describe, expect, it } from 'vitest'
import type { Template, TemplateConfiguration } from '../types/template'
import { templateLinkedEntries, templatePlaces } from './templateGroups'

function withConfiguration(configuration: Partial<TemplateConfiguration>): Template {
  return {
    id: 't',
    name: 'T',
    description: '',
    category: '',
    icon: '',
    metadata: { created: '', modified: '' },
    configuration: { characters: [], locations: [], region: '', sceneType: 'Generic', instructions: '', ...configuration },
  }
}

describe('templatePlaces', () => {
  it('va de la région au sous-lieu, sans doublon ni vide', () => {
    expect(
      templatePlaces(
        withConfiguration({
          region: 'Daïlon',
          selectedRegion: 'Daïlon',
          locations: ['La Forge'],
          subLocation: 'La Forge',
          selectedSubLocations: ['La Forge', ' '],
        }),
      ),
    ).toEqual(['Daïlon', 'La Forge'])
    expect(templatePlaces(withConfiguration({}))).toEqual([])
  })
})

describe('templateLinkedEntries', () => {
  it('écarte les personnages et lieux déjà nommés, et ce qui n’est pas une fiche', () => {
    const template = withConfiguration({
      characters: ['Uresaïr'],
      locations: ['La Forge'],
      contextSelections: {
        characters_full: ['Uresaïr', 'Valkazer'],
        locations_full: ['La Forge'],
        items_excerpt: ['Relique'],
        generation_settings: { model: 'gpt' },
      } as never,
    })
    expect(templateLinkedEntries(template)).toEqual(['Valkazer', 'Relique'])
    expect(templateLinkedEntries(withConfiguration({}))).toEqual([])
  })
})
