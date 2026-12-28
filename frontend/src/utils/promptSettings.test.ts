import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { useContextConfigStore } from '../store/contextConfigStore'
import { useNarrativeGuidesStore } from '../store/narrativeGuidesStore'
import { useVocabularyStore } from '../store/vocabularyStore'
import { currentGraphGenerationSettings } from './graphGenerationSettings'
import { currentPromptSettings, usePromptSettings } from './promptSettings'
import { safeStorage } from './safeStorage'

const INITIAL_CONTEXT = useContextConfigStore.getInitialState()
const INITIAL_VOCABULARY = useVocabularyStore.getInitialState()
const INITIAL_GUIDES = useNarrativeGuidesStore.getInitialState()

afterEach(() => {
  useContextConfigStore.setState(INITIAL_CONTEXT, true)
  useVocabularyStore.setState(INITIAL_VOCABULARY, true)
  useNarrativeGuidesStore.setState(INITIAL_GUIDES, true)
})

describe('réglages du contenu du prompt', () => {
  it('sans réglage : fiches entières, narratif, termes cités seulement, guides', () => {
    expect(currentPromptSettings()).toEqual({
      organization_mode: 'narrative',
      vocabulary_config: {
        Mondialement: 'auto',
        Régionalement: 'auto',
        Localement: 'none',
        Communautaire: 'none',
        'Intra-spécifique': 'none',
        Occulte: 'none',
      },
      include_narrative_guides: true,
    })
  })

  it('chaque réglage atteint toute requête du graphe', () => {
    useContextConfigStore.setState({
      fieldConfigs: { character: ['Voix'], item: ['Usage'] },
      essentialFields: { character: ['Nom'] },
      narrowedFields: { character: true },
      organization: 'minimal',
    })
    useVocabularyStore.getState().setLevelMode('Occulte', 'all')
    useNarrativeGuidesStore.getState().toggleGuides()
    expect(currentGraphGenerationSettings(undefined, 'gpt-6-luna')).toMatchObject({
      field_configs: { character: ['Nom', 'Voix'] },
      organization_mode: 'minimal',
      vocabulary_config: { Occulte: 'all' },
      include_narrative_guides: false,
    })
  })

  it('suivi : même objet tant que rien ne change, un autre dès qu’un réglage change', () => {
    const { result } = renderHook(() => usePromptSettings())
    const before = result.current
    act(() => useContextConfigStore.setState({ isLoading: true }))
    expect(result.current).toBe(before)
    act(() => useNarrativeGuidesStore.getState().toggleGuides())
    expect(result.current.include_narrative_guides).toBe(false)
  })
})

describe('vocabulaire gardé avant le 2026-12-28', () => {
  const rehydrate = async (vocabularyConfig: Record<string, string>) => {
    safeStorage.setItem('vocabulary_store', JSON.stringify({ state: { vocabularyConfig }, version: 0 }))
    await useVocabularyStore.persist.rehydrate()
    return useVocabularyStore.getState().vocabularyConfig
  }
  const OLD_DEFAULT = { Mondialement: 'all', Régionalement: 'all', Localement: 'none', Communautaire: 'none', Occulte: 'none' }

  it('ancien défaut, sans effet alors : remplacé par « Automatique »', async () => {
    expect(await rehydrate(OLD_DEFAULT)).toEqual(INITIAL_VOCABULARY.vocabularyConfig)
  })

  it('choix de l’auteur : gardé, le niveau ajouté prend son défaut', async () => {
    expect(await rehydrate({ ...OLD_DEFAULT, Occulte: 'auto' })).toEqual({
      ...OLD_DEFAULT,
      Occulte: 'auto',
      'Intra-spécifique': 'none',
    })
  })
})
