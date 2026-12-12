/**
 * Story 20.27 lot C : une suite générée depuis le graphe envoie les réglages des scènes
 * (Réglages › Modèles et budget). Le plafond de l'appel l'emporte ; sans plafond dans l'appel,
 * celui des Réglages vaut (NodeEditorPanel, petit lot, menu du canvas).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Node } from 'reactflow'
import { useGraphStore } from '../store/graphStore'
import { useSceneGenerationSettingsStore } from '../store/sceneGenerationSettingsStore'
import { defaultSceneGenerationSettings } from '../utils/sceneGenerationSettings'
import * as graphAPI from '../api/graph'

vi.mock('../api/graph', () => ({
  generateNode: vi.fn(),
  regenerateNode: vi.fn(),
  detectContextDropping: vi.fn(),
  loadGraph: vi.fn(),
  saveGraph: vi.fn(),
  saveGraphAndWrite: vi.fn(),
  validateGraph: vi.fn(),
  calculateLayout: vi.fn(),
}))

const parent: Node = {
  id: 'parent-1',
  type: 'dialogueNode',
  position: { x: 0, y: 0 },
  data: { id: 'parent-1', speaker: 'PNJ', line: 'Parent' },
}

function sentRequest(): Record<string, unknown> {
  return vi.mocked(graphAPI.generateNode).mock.calls[0][0] as unknown as Record<string, unknown>
}

describe('generationSlice — réglages des scènes (story 20.27 lot C)', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    vi.clearAllMocks()
    useGraphStore.getState().addNode(parent)
    useSceneGenerationSettingsStore.setState({
      settings: {
        ...defaultSceneGenerationSettings(),
        gameRules: 'Règle maison',
        systemPrompt: 'Prompt maison',
        choices: { mode: 'capped', max: 3 },
        maxCompletionTokens: 2000,
      },
    })
    vi.mocked(graphAPI.generateNode).mockResolvedValue({
      node: { id: 'generated-1', type: 'dialogueNode', speaker: 'PNJ', line: 'Réponse' },
      suggested_connections: [],
      parent_node_id: 'parent-1',
    })
    vi.mocked(graphAPI.detectContextDropping).mockResolvedValue({
      summary: '0 cas',
      case_count: 0,
      cases: [],
      rules_profile_effective: 'strict',
      message: null,
    })
  })

  it('sans plafond dans l’appel : celui des Réglages, avec règles, prompt et longueur', async () => {
    await useGraphStore.getState().generateFromNode('parent-1', 'Suite', {})

    expect(sentRequest()).toMatchObject({
      game_rules: 'Règle maison',
      system_prompt_override: 'Prompt maison',
      max_choices: 3,
      choices_mode: 'capped',
      max_completion_tokens: 2000,
    })
  })

  it('plafond de l’appel : il l’emporte ; `null` = libre', async () => {
    await useGraphStore.getState().generateFromNode('parent-1', 'Suite', { max_choices: 5 })
    expect(sentRequest()).toMatchObject({ max_choices: 5, choices_mode: 'capped' })

    vi.mocked(graphAPI.generateNode).mockClear()
    await useGraphStore.getState().generateFromNode('parent-1', 'Suite', { max_choices: null })
    expect(sentRequest()).toMatchObject({ choices_mode: 'free' })
    expect(sentRequest()).not.toHaveProperty('max_choices')
  })
})
