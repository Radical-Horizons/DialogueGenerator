/** @vitest-environment jsdom */
import { describe, expect, it } from 'vitest'
import type { TemplateConfiguration } from '../types/template'
import { resolveTemplateReferences } from './templateReferences'

const configuration: TemplateConfiguration = {
  characters: ['Seigneuresse Uresaïr', 'Barvas le Juge-Mendiant'],
  locations: ['Antichambre des Impossibles'],
  region: 'Antichambre des Impossibles',
  sceneType: 'Generic',
  instructions: '',
  contextSelections: {
    characters_full: ['Seigneuresse Uresaïr'],
    characters_excerpt: [],
    locations_full: [],
    locations_excerpt: [],
    items_full: [],
    items_excerpt: [],
    species_full: [],
    species_excerpt: [],
    communities_full: [],
    communities_excerpt: [],
    dialogues_examples: [],
    narrative_structures: [],
    chapters: [],
    scenes: [],
  },
}

describe('resolveTemplateReferences', () => {
  it('remet les anciens noms au nom du GDD, sans doublon, et laisse les autres', () => {
    const resolved = resolveTemplateReferences(
      { ...configuration, characters: [...configuration.characters, 'Uresaïr'] },
      { 'Seigneuresse Uresaïr': 'Uresaïr' },
    )
    expect(resolved.characters).toEqual(['Uresaïr', 'Barvas le Juge-Mendiant'])
    expect(resolved.contextSelections?.characters_full).toEqual(['Uresaïr'])
    expect(configuration.characters[0]).toBe('Seigneuresse Uresaïr')
  })
})
