/**
 * « Générer » sur un choix testé : seules les issues vides reviennent du serveur. Elles se
 * branchent sur la barre de test ; les issues écrites gardent leur lien, et le dialogue ne
 * gagne aucun fil direct vers la nouvelle réplique (un choix testé n'a pas de `targetNode`).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import type { Node } from 'reactflow'
import { useGraphStore } from '../store/graphStore'
import { useTemplateSessionStore } from '../store/templateSessionStore'
import * as graphAPI from '../api/graph'

vi.mock('../api/graph', () => ({
  loadGraph: vi.fn(),
  saveGraph: vi.fn(),
  saveGraphAndWrite: vi.fn(),
  generateNode: vi.fn(),
  detectContextDropping: vi.fn(),
  validateGraph: vi.fn(),
  calculateLayout: vi.fn(),
}))

vi.mock('../api/documents', () => ({
  getDocument: vi.fn(),
  getLayout: vi.fn(),
  putDocument: vi.fn(),
  putLayout: vi.fn(),
}))

const TEST_BAR_ID = 'test-node-START-choice-0'

const parent: Node = {
  id: 'START',
  type: 'dialogueNode',
  position: { x: 0, y: 0 },
  data: {
    id: 'START',
    speaker: 'PNJ',
    line: 'Alors ?',
    choices: [{ choiceId: 'c-tenter', text: 'Tenter', test: 'Raison+Diplomatie:8' }],
  },
}

describe('generateFromNode sur un choix testé', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    useTemplateSessionStore.getState().setContextDroppingRulesOverlay(null)
    vi.mocked(graphAPI.generateNode).mockReset()
    useGraphStore.getState().addNode(structuredClone(parent))
    useGraphStore.getState().addNode({
      id: 'NODE_DEJA',
      type: 'dialogueNode',
      position: { x: 0, y: 600 },
      data: { id: 'NODE_DEJA', speaker: 'PNJ', line: '« Déjà écrit. »' },
    })
    useGraphStore.getState().addNode({
      id: TEST_BAR_ID,
      type: 'testNode',
      position: { x: 0, y: 280 },
      data: { id: TEST_BAR_ID, test: 'Raison+Diplomatie:8', line: 'Tenter' },
    })
    useGraphStore
      .getState()
      .connectNodes(TEST_BAR_ID, 'NODE_DEJA', undefined, 'test-success', 'success')
  })

  it('branche la seule issue renvoyée sans toucher aux autres ni relier le dialogue', async () => {
    vi.mocked(graphAPI.generateNode).mockResolvedValueOnce({
      node: { id: 'NODE_ECHEC', speaker: 'PNJ', line: '« Non. »' },
      suggested_connections: [
        {
          from: TEST_BAR_ID,
          to: 'NODE_ECHEC',
          via_choice_index: null,
          connection_type: 'test-failure',
        },
      ],
      parent_node_id: 'START',
    } as never)

    await useGraphStore.getState().generateFromNode('START', 'Suite', { target_choice_index: 0 })

    const state = useGraphStore.getState()
    const choice = (
      state.nodes.find((n) => n.id === 'START')?.data as {
        choices: Array<Record<string, string | undefined>>
      }
    ).choices[0]
    expect(choice.testSuccessNode).toBe('NODE_DEJA')
    expect(choice.testFailureNode).toBe('NODE_ECHEC')
    expect(choice.targetNode).toBeUndefined()
    expect(state.edges.filter((e) => e.source === 'START' && e.target === 'NODE_ECHEC')).toEqual([])
    expect(
      state.edges.filter((e) => e.source === TEST_BAR_ID && e.target === 'NODE_ECHEC')
    ).toHaveLength(1)
  })
})
