import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useContextConfigStore } from '../../../store/contextConfigStore'
import { useNarrativeGuidesStore } from '../../../store/narrativeGuidesStore'
import { useSceneGenerationSettingsStore } from '../../../store/sceneGenerationSettingsStore'
import { useVocabularyStore } from '../../../store/vocabularyStore'
import { defaultSceneGenerationSettings } from '../../../utils/sceneGenerationSettings'
import { emptySelection } from '../../../utils/sceneSheet'
import { buildSceneOptimizeRequest, type SceneGenerationWithVoice } from './sceneOptimizeRequest'

const generation: SceneGenerationWithVoice = {
  contextSelections: { ...emptySelection(), characters_full: ['Grish'] },
  npcSpeakerId: 'Grish',
  playerCharacterId: 'Uresaïr',
  brief: 'Une forge, la nuit.',
  narrativeTags: ['tension'],
  authorProfileId: 'sobre',
  authorProfile: 'Sois sobre.',
  maxContextTokens: undefined,
}

const settle = (systemPrompt: string | null) =>
  useSceneGenerationSettingsStore.setState({ settings: { ...defaultSceneGenerationSettings(), systemPrompt } })

const INITIAL_CONFIG = useContextConfigStore.getState()
const INITIAL_GUIDES = useNarrativeGuidesStore.getState()
const INITIAL_VOCABULARY = useVocabularyStore.getState()

describe('buildSceneOptimizeRequest', () => {
  beforeEach(() => {
    useContextConfigStore.setState({
      fieldConfigs: { character: ['Nom', 'Occupation'], location: [] },
      essentialFields: { character: ['Résumé', 'Nom'] },
      narrowedFields: { character: true },
      organization: 'narrative',
      contextOptimizationPinnedKeys: ['characters:Grish'],
      contextOptimizationStrategy: 'aggressive',
      contextOptimizationProxyThreshold: 40,
    })
    useNarrativeGuidesStore.setState({ includeNarrativeGuides: false })
    useVocabularyStore.setState({ vocabularyConfig: { Mondialement: 'all' } as never })
  })

  afterEach(() => {
    settle(null)
    useContextConfigStore.setState(INITIAL_CONFIG, true)
    useNarrativeGuidesStore.setState(INITIAL_GUIDES, true)
    useVocabularyStore.setState(INITIAL_VOCABULARY, true)
  })

  it('part de la fiche de scène et des réglages de contexte, sans rien d’autre', () => {
    expect(JSON.parse(JSON.stringify(buildSceneOptimizeRequest(generation)))).toEqual({
      user_instructions:
        'Brief de la scène : Une forge, la nuit.\n\nEcris la réponse du PNJ à ce que dit le PJ',
      context_selections: { ...emptySelection(), characters_full: ['Grish'] },
      npc_speaker_id: 'Grish',
      max_context_tokens: 40000,
      author_profile: 'Sois sobre.',
      max_choices: null,
      choices_mode: 'free',
      narrative_tags: ['tension'],
      vocabulary_config: { Mondialement: 'all' },
      include_narrative_guides: false,
      field_configs: { character: ['Résumé', 'Nom', 'Occupation'] },
      organization_mode: 'narrative',
      optimization_rules: {
        pinned_entity_keys: ['characters:Grish'],
        strategy: 'aggressive',
        pre_generation_proxy_warning_threshold_percent: 40,
      },
    })
  })

  it('suit le budget de la fiche', () => {
    expect(buildSceneOptimizeRequest({ ...generation, maxContextTokens: 10000 }).max_context_tokens).toBe(10000)
  })

  it('mesure le contexte avec le prompt système des Réglages, celui que la génération envoie', () => {
    settle('Écris court.')
    expect(buildSceneOptimizeRequest(generation).system_prompt_override).toBe('Écris court.')
  })

  it.each([null, '  '])('laisse le prompt du serveur quand le réglage est vide (%j)', (value) => {
    settle(value)
    expect(buildSceneOptimizeRequest(generation).system_prompt_override).toBeUndefined()
  })
})
