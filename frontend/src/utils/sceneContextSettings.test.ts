/**
 * Story 20.25 lot A : budget de la fiche, réglages envoyés par les générations du graphe,
 * fiches liées modifiées depuis le tiroir Contexte.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { useLLMStore } from '../store/llmStore'
import {
  currentGraphGenerationSettings,
  graphGenerationSettings,
  reasoningEffortFor,
} from './graphGenerationSettings'
import {
  applySelectionsToSheet,
  buildSceneGeneration,
  emptySelection,
  removeLinkedEntry,
  sceneContextBudget,
  setLinkedEntryMode,
  withSceneContextBudget,
  type SceneSheet,
} from './sceneSheet'
import { useSceneGenerationSettingsStore } from '../store/sceneGenerationSettingsStore'
import { currentPromptSettings } from './promptSettings'
import { defaultSceneGenerationSettings, sceneGenerationRequestFields } from './sceneGenerationSettings'

const SHEET: SceneSheet = {
  npcs: [{ name: 'Grish', entryId: null }],
  pc: { name: 'Uresaïr', entryId: null },
  place: null,
  brief: '',
  linkedEntries: [
    { category: 'characters', name: 'Ama', mode: 'full', entryId: null },
    { category: 'items', name: 'Marteau', mode: 'excerpt', entryId: null },
    { category: 'chapters', name: 'Chapitre 1', entryId: null },
  ],
}

describe('budget de contexte de la fiche', () => {
  it('AUTO par défaut, valeur hors liste lue comme AUTO', () => {
    expect(sceneContextBudget(SHEET)).toBe('auto')
    expect(sceneContextBudget({ ...SHEET, contextBudget: 12345 as never })).toBe('auto')
  })

  it('un plafond s’écrit, AUTO retire le champ', () => {
    const capped = withSceneContextBudget(SHEET, 20000)
    expect(sceneContextBudget(capped)).toBe(20000)
    expect('contextBudget' in withSceneContextBudget(capped, 'auto')).toBe(false)
  })

  it('la génération porte le plafond, AUTO n’envoie rien', () => {
    const base = { nodes: [], parentNodeId: null, characters: [] }
    expect(buildSceneGeneration({ ...base, sheet: SHEET }).maxContextTokens).toBeUndefined()
    expect(
      buildSceneGeneration({ ...base, sheet: withSceneContextBudget(SHEET, 80000) }).maxContextTokens,
    ).toBe(80000)
  })
})

describe('réglages envoyés par les générations du graphe', () => {
  // Réglages › Génération des scènes (20.27 lot C) : toujours envoyés, testés à part.
  const sceneFields = { ...sceneGenerationRequestFields(defaultSceneGenerationSettings()), ...currentPromptSettings() }

  beforeEach(() => {
    useLLMStore.setState({ model: 'gpt-6.2-sol', reasoningEffort: 'default' })
    useSceneGenerationSettingsStore.setState({ settings: defaultSceneGenerationSettings() })
  })

  it('défaut du modèle : ni budget ni raisonnement', () => {
    expect(graphGenerationSettings({ maxContextTokens: undefined, model: 'gpt-6.2-sol', reasoningEffort: 'default' })).toEqual(sceneFields)
  })

  it('budget et raisonnement d’un modèle qui en a', () => {
    expect(
      graphGenerationSettings({ maxContextTokens: 20000, model: 'gpt-6.2-sol', reasoningEffort: 'high' }),
    ).toEqual({ ...sceneFields, max_context_tokens: 20000, reasoning_effort: 'high' })
  })

  it('jamais « none » pour GPT-6.2, jamais de raisonnement pour Mistral', () => {
    expect(reasoningEffortFor('gpt-6.2-sol', 'none')).toBeUndefined()
    expect(reasoningEffortFor('gpt-6-luna', 'none')).toBe('none')
    expect(reasoningEffortFor('mistral-large-latest', 'high')).toBeUndefined()
  })

  it('lit le modèle et le raisonnement de session', () => {
    useLLMStore.setState({ reasoningEffort: 'low' })
    expect(currentGraphGenerationSettings(10000)).toEqual({ ...sceneFields, max_context_tokens: 10000, reasoning_effort: 'low' })
  })
})

describe('fiches liées modifiées depuis le tiroir', () => {
  it('retirer et passer en extrait', () => {
    expect(removeLinkedEntry(SHEET, 'characters', 'ama').linkedEntries.map((e) => e.name)).toEqual([
      'Marteau',
      'Chapitre 1',
    ])
    expect(setLinkedEntryMode(SHEET, 'characters', 'Ama', 'excerpt').linkedEntries[0].mode).toBe('excerpt')
    expect(setLinkedEntryMode(SHEET, 'chapters', 'Chapitre 1', 'excerpt')).toBe(SHEET)
  })

  it('une proposition d’optimisation change les modes et retire ce qu’elle n’envoie plus', () => {
    const next = applySelectionsToSheet(SHEET, {
      ...emptySelection(),
      characters_full: ['Grish'],
      characters_excerpt: ['Uresaïr', 'Ama'],
      chapters: ['Chapitre 1'],
    })
    expect(next.linkedEntries).toEqual([
      { category: 'characters', name: 'Ama', mode: 'excerpt', entryId: null },
      { category: 'chapters', name: 'Chapitre 1', entryId: null },
    ])
    expect(next.npcs).toEqual(SHEET.npcs)
  })
})
