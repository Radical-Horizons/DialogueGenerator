/**
 * Story 20.5, lot B : une génération du graphe part du modèle de session (barre d'état),
 * plus de `DEFAULT_MODEL` en dur.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useGraphStore } from '../../store/graphStore'
import { useLLMStore } from '../../store/llmStore'

// Budget lu à l'ouverture du panneau (story 20.10) : sous le plafond.
vi.mock('../../api/costs', () => ({
  getBudget: vi.fn().mockResolvedValue({ quota: 20, amount: 0, percentage: 0, remaining: 20 }),
}))
vi.mock('../../api/config', () => ({
  listLLMModels: vi.fn().mockResolvedValue({ models: [], total: 0 }),
}))
vi.mock('./CostEstimationBadge', () => ({ CostEstimationBadge: () => null }))
vi.mock('../../hooks/useCostGovernance', () => ({
  useCostGovernance: () => ({ checkBudget: vi.fn().mockResolvedValue({ allowed: true }), isBlocked: false }),
}))

import { AIGenerationPanel } from './AIGenerationPanel'

describe('AIGenerationPanel — modèle de session', () => {
  const generateFromNode = vi.fn().mockResolvedValue({ nodeId: null })

  beforeEach(() => {
    generateFromNode.mockClear()
    useLLMStore.setState({ model: 'gpt-6-luna' })
    useGraphStore.setState({
      nodes: [
        {
          id: 'node-1',
          type: 'dialogueNode',
          position: { x: 0, y: 0 },
          data: { id: 'node-1', speaker: 'Grish', line: 'Bien.' },
        },
      ],
      edges: [],
      generateFromNode,
    })
  })

  it('part du modèle choisi dans la barre et le suit quand il change', async () => {
    render(<AIGenerationPanel parentNodeId="node-1" onClose={() => {}} />)
    fireEvent.click(screen.getByTestId('ai-generation-submit'))
    await waitFor(() => expect(generateFromNode).toHaveBeenCalledTimes(1))
    expect(generateFromNode.mock.calls[0][2].llm_model_identifier).toBe('gpt-6-luna')

    act(() => useLLMStore.setState({ model: 'gpt-6.2-sol' }))
    fireEvent.click(screen.getByTestId('ai-generation-submit'))
    await waitFor(() => expect(generateFromNode).toHaveBeenCalledTimes(2))
    expect(generateFromNode.mock.calls[1][2].llm_model_identifier).toBe('gpt-6.2-sol')
  })
})
