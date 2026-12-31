/**
 * Store graphe — validation lore explicite (FR38) : fusion avec validation structurelle.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useGraphStore } from '../store/graphStore'
import * as graphAPI from '../api/graph'

vi.mock('../api/graph')

const minimalNode = {
  id: 'A',
  type: 'dialogueNode' as const,
  position: { x: 0, y: 0 },
  data: { id: 'A', displayName: 'A', line: 'Hello' },
}

describe('graphStore — validateLoreExplicit / validateGraph + lore', () => {
  beforeEach(() => {
    localStorage.clear()
    useGraphStore.getState().resetGraph()
    vi.clearAllMocks()
  })

  it('validateLoreExplicit fusionne les erreurs lore et enregistre le résumé', async () => {
    useGraphStore.setState({
      nodes: [minimalNode],
      edges: [],
      validationErrors: [],
    })
    vi.mocked(graphAPI.validateLoreExplicit).mockResolvedValue({
      valid: false,
      errors: [
        {
          type: 'lore_contradiction_explicit',
          node_id: 'A',
          message: 'Contradiction test',
          severity: 'error',
        },
      ],
      warnings: [],
      contradiction_count: 1,
      nodes_with_contradictions_count: 1,
      potential_warnings_count: 0,
      nodes_with_potential_warnings_count: 0,
      summary: '1 contradiction explicite dans 1 nœud',
      summary_explicit_only: '1 contradiction explicite dans 1 nœud',
    })
    await useGraphStore.getState().validateLoreExplicit()
    const s = useGraphStore.getState()
    expect(s.loreExplicitValidationSummary).toBe('1 contradiction explicite dans 1 nœud')
    expect(s.validationErrors.some((e) => e.type === 'lore_contradiction_explicit')).toBe(true)
  })

  it('réponse arrivée après un changement de scène : ignorée', async () => {
    useGraphStore.setState({ nodes: [minimalNode], edges: [], validationErrors: [], documentId: 'a', activeLoadSeq: 1 })
    let answer: (value: Awaited<ReturnType<typeof graphAPI.validateLoreExplicit>>) => void = () => {}
    vi.mocked(graphAPI.validateLoreExplicit).mockReturnValue(new Promise((resolve) => (answer = resolve)))
    const asked = useGraphStore.getState().validateLoreExplicit()
    useGraphStore.setState({ documentId: 'b', activeLoadSeq: 2 })
    answer({
      valid: false,
      errors: [{ type: 'lore_contradiction_explicit', node_id: 'A', message: 'Contradiction', severity: 'error' }],
      warnings: [],
      contradiction_count: 1,
      nodes_with_contradictions_count: 1,
      potential_warnings_count: 0,
      nodes_with_potential_warnings_count: 0,
      summary: '1 contradiction',
      summary_explicit_only: '1 contradiction',
    })
    await asked
    expect(useGraphStore.getState().validationErrors).toEqual([])
    expect(useGraphStore.getState().loreExplicitValidationSummary).toBeNull()
  })

  it('sans sélections données, envoie celles de la fiche de scène et son brief (20.25)', async () => {
    useGraphStore.setState({
      nodes: [{ ...minimalNode, id: 'START', data: { id: 'START', speaker: 'Grish', line: 'Ah.' } }],
      edges: [],
      validationErrors: [],
      scene: {
        npcs: [{ name: 'Grish', entryId: 'grish' }],
        pc: { name: 'Uresaïr', entryId: 'uresair' },
        place: null,
        linkedEntries: [{ category: 'items', name: 'Marteau', entryId: 'marteau' }],
        brief: 'Grish propose de réparer.',
        tones: [],
        authorProfileId: null,
      } as never,
    })
    vi.mocked(graphAPI.validateLoreExplicit).mockResolvedValue({
      valid: true,
      errors: [],
      warnings: [],
      contradiction_count: 0,
      nodes_with_contradictions_count: 0,
      potential_warnings_count: 0,
      nodes_with_potential_warnings_count: 0,
      summary: '',
      summary_explicit_only: '',
    })
    await useGraphStore.getState().validateLoreExplicit()
    const body = vi.mocked(graphAPI.validateLoreExplicit).mock.calls[0][0]
    expect(JSON.stringify(body.context_selections)).toContain('Grish')
    expect(JSON.stringify(body.context_selections)).toContain('Marteau')
    expect(body.scene_instruction).toContain('Grish propose de réparer.')
  })

  it('validateLoreExplicit recalcule highlightedCycleNodes après fusion avec les warnings structurels', async () => {
    const nodeB = {
      ...minimalNode,
      id: 'B',
      data: { ...minimalNode.data, id: 'B', displayName: 'B' },
    }
    useGraphStore.setState({
      nodes: [minimalNode, nodeB],
      edges: [],
      intentionalCycles: [],
      validationErrors: [
        {
          type: 'cycle_detected',
          severity: 'warning' as const,
          message: 'Cycle détecté',
          cycle_id: 'cycle_test',
          cycle_path: 'A → B → A',
          cycle_nodes: ['A', 'B'],
        },
      ],
      highlightedCycleNodes: ['A', 'B'],
    })
    vi.mocked(graphAPI.validateLoreExplicit).mockResolvedValue({
      valid: true,
      errors: [],
      warnings: [],
      contradiction_count: 0,
      nodes_with_contradictions_count: 0,
      potential_warnings_count: 0,
      nodes_with_potential_warnings_count: 0,
      summary: '',
      summary_explicit_only: '',
    })
    await useGraphStore.getState().validateLoreExplicit()
    const after = useGraphStore.getState()
    expect(after.highlightedCycleNodes.slice().sort()).toEqual(['A', 'B'])
  })

  it('validateGraph conserve les erreurs lore existantes', async () => {
    useGraphStore.setState({
      nodes: [minimalNode],
      edges: [],
      validationErrors: [
        {
          type: 'lore_contradiction_explicit',
          node_id: 'A',
          message: 'Lore',
          severity: 'error',
        },
      ],
    })
    vi.mocked(graphAPI.validateGraph).mockResolvedValue({
      valid: true,
      errors: [],
      warnings: [],
    })
    await useGraphStore.getState().validateGraph()
    expect(
      useGraphStore.getState().validationErrors.some((e) => e.type === 'lore_contradiction_explicit')
    ).toBe(true)
  })
})
