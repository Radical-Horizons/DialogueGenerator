import { describe, expect, it } from 'vitest'
import type { SceneSheet } from './sceneSheet'
import { sceneSuggestionRequest } from './templateSuggestionRequest'

const emptySheet: SceneSheet = { npcs: [], pc: null, place: null, brief: '', linkedEntries: [] }

const sheet: SceneSheet = {
  ...emptySheet,
  pc: { name: 'Voknir', entryId: null },
  npcs: [{ name: 'Uresaïr', entryId: null }],
  place: { name: 'Antichambre des Impossibles', entryId: null },
  brief: 'Une confrontation tendue.',
}

describe('sceneSuggestionRequest', () => {
  it('prend brief, distribution et lieu de la fiche de scène', () => {
    expect(sceneSuggestionRequest(sheet)).toEqual({
      instructions: 'Une confrontation tendue.',
      sceneType: '',
      characters: ['Voknir', 'Uresaïr'],
      locations: ['Antichambre des Impossibles'],
    })
  })

  it('sans fiche remplie, aucun signal ne part', () => {
    expect(sceneSuggestionRequest(emptySheet)).toEqual({
      instructions: '',
      sceneType: '',
      characters: [],
      locations: [],
    })
  })
})
