/**
 * Story 20.8 : ouvert par « À ÉCRIRE », le panneau a déjà sa réponse et annonce combien d'issues
 * il écrira ; le serveur écrit toutes celles qui sont vides, l'estimation de coût aussi.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useGraphStore } from '../../store/graphStore'
import { toTextCardsWorkingLayout } from '../../utils/syncDocLayout'

const estimated = vi.hoisted(() => vi.fn())

// Budget lu à l'ouverture du panneau (story 20.10) : sous le plafond.
vi.mock('../../api/costs', () => ({
  getBudget: vi.fn().mockResolvedValue({ quota: 20, amount: 0, percentage: 0, remaining: 20 }),
}))
vi.mock('../../api/graph', () => ({ generateNode: vi.fn(), detectContextDropping: vi.fn() }))

vi.mock('../../api/config', () => ({
  listLLMModels: vi.fn().mockResolvedValue({ models: [], total: 0 }),
  getLLMModels: vi.fn().mockResolvedValue({ models: [], total: 0 }),
}))
vi.mock('./CostEstimationBadge', () => ({
  CostEstimationBadge: (props: { estimateRequest: unknown }) => {
    estimated(props.estimateRequest)
    return null
  },
}))
vi.mock('../../hooks/useCostGovernance', () => ({
  useCostGovernance: () => ({ checkBudget: async () => ({ allowed: true }), isBlocked: false }),
}))

import { AIGenerationPanel } from './AIGenerationPanel'
import * as graphAPI from '../../api/graph'
import { toastManager } from '../shared/Toast'

const card = (id: string, data: Record<string, unknown> = {}) => ({
  id,
  type: 'dialogueNode',
  position: { x: 0, y: 0 },
  data: { id, speaker: 'PNJ', line: id, ...data },
})

function open(
  outcomes: Record<string, string>,
  choiceIndex: number | null = 1,
  outcome: 'critical-failure' | 'failure' | 'success' | 'critical-success' | null = null
) {
  useGraphStore.setState({
    nodes: [
      card('START', {
        choices: [
          { choiceId: 'c0', text: 'Saluer' },
          { choiceId: 'c1', text: 'Forcer', test: 'Force:12', ...outcomes },
        ],
      }),
      card('a'),
    ],
    edges: [],
  })
  render(
    <AIGenerationPanel
      parentNodeId="START"
      initialChoiceIndex={choiceIndex}
      initialOutcome={outcome}
      onClose={() => {}}
    />
  )
}

const submit = () => screen.getByRole('button', { name: /^Générer : / })

describe('AIGenerationPanel — issues de test', () => {
  beforeEach(() => {
    estimated.mockClear()
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({ layout: toTextCardsWorkingLayout({ nodes: {}, nodesLR: {} }), canEditDocument: true })
  })

  it('réponse déjà choisie, rien d’écrit : 4 issues annoncées', () => {
    open({})
    expect(screen.getByTestId('ai-generation-outcomes')).toHaveTextContent(/^4 issues à écrire/)
    expect(submit()).toBeEnabled()
  })

  it('une écrite, une à `END`, une vers une carte disparue : 3 issues, la disparue part vide à l’estimation', () => {
    open({ testSuccessNode: 'a', testFailureNode: 'END', testCriticalFailureNode: 'disparue' })
    const announcement = screen.getByTestId('ai-generation-outcomes')
    expect(announcement).toHaveTextContent(/^3 issues à écrire/)
    expect(announcement).not.toHaveTextContent(/: Réussite,|, Réussite,/)
    const [request] = estimated.mock.calls[estimated.mock.calls.length - 1] as [{ parent_node_content: unknown }]
    expect(JSON.stringify(request.parent_node_content)).not.toContain('disparue')
  })

  it.each([
    [3, '3 issues générées pour : Forcer'],
    [1, 'Nœud généré pour : Forcer'],
  ])('4 annoncées, %i reçue(s) : la demande vise la réponse, le message compte les cartes reçues', async (count, message) => {
    const show = vi.spyOn(toastManager, 'show')
    const outcomes = ['critical-failure', 'failure', 'success'].slice(0, count)
    vi.mocked(graphAPI.generateNode).mockResolvedValue({
      nodes: outcomes.map((outcome) => ({ id: `gen-${outcome}`, speaker: 'PNJ', line: outcome })),
      suggested_connections: outcomes.map((outcome) => ({
        from: 'test-node-START-choice-1',
        to: `gen-${outcome}`,
        connection_type: `test-${outcome}`,
      })),
      parent_node_id: 'START',
    } as never)
    open({})
    fireEvent.click(submit())
    await waitFor(() => expect(show).toHaveBeenCalledWith(message, 'success', 2000, undefined))
    expect(vi.mocked(graphAPI.generateNode).mock.calls.at(-1)![0]).toMatchObject({
      parent_node_id: 'START',
      target_choice_index: 1,
      generate_all_choices: false,
    })
    show.mockRestore()
  })

  it('tout est écrit : le panneau dit comment en réécrire une et ne génère pas', () => {
    open({ testCriticalFailureNode: 'a', testFailureNode: 'a', testSuccessNode: 'a', testCriticalSuccessNode: 'a' })
    expect(screen.getByTestId('ai-generation-outcomes')).toHaveTextContent('supprimez d’abord sa carte')
    expect(submit()).toBeDisabled()
  })

  // Story 20.8 lot B : « À ÉCRIRE » d'une ligne d'issue n'écrit qu'elle.
  it('une issue visée (Échec, la réussite écrite) : 1 issue annoncée, estimation et demande la portent', async () => {
    open({ testSuccessNode: 'a' }, 1, 'failure')
    expect(screen.getByTestId('ai-generation-outcomes')).toHaveTextContent('1 issue à écrire : Échec.')
    const [request] = estimated.mock.calls[estimated.mock.calls.length - 1] as [Record<string, unknown>]
    expect(request).toMatchObject({ target_choice_index: 1, target_outcome: 'failure' })
    vi.mocked(graphAPI.generateNode).mockResolvedValue({
      nodes: [{ id: 'gen-failure', speaker: 'PNJ', line: 'x' }],
      suggested_connections: [
        { from: 'test-node-START-choice-1', to: 'gen-failure', connection_type: 'test-failure' },
      ],
      parent_node_id: 'START',
    } as never)
    fireEvent.click(submit())
    await waitFor(() => expect(vi.mocked(graphAPI.generateNode)).toHaveBeenCalled())
    expect(vi.mocked(graphAPI.generateNode).mock.calls.at(-1)![0]).toMatchObject({
      target_choice_index: 1,
      target_outcome: 'failure',
    })
  })

  it('« 4 ISSUES » : aucune issue visée, la demande n’en porte pas', () => {
    open({}, 1, null)
    const [request] = estimated.mock.calls[estimated.mock.calls.length - 1] as [Record<string, unknown>]
    expect(request).not.toHaveProperty('target_outcome')
  })

  it('issue visée déjà écrite : le panneau le dit et ne génère pas', () => {
    open({ testFailureNode: 'a' }, 1, 'failure')
    expect(screen.getByTestId('ai-generation-outcomes')).toHaveTextContent('L’issue Échec de cette réponse est déjà écrite')
    expect(submit()).toBeDisabled()
  })

  it('choisir une autre réponse oublie l’issue visée', () => {
    open({}, 1, 'failure')
    fireEvent.click(screen.getByTestId('ai-gen-choice-0'))
    fireEvent.click(screen.getByTestId('ai-gen-choice-1'))
    expect(screen.getByTestId('ai-generation-outcomes')).toHaveTextContent(/^4 issues à écrire/)
  })

  it('réponse sans test, ou panneau ouvert sans réponse : aucune annonce', () => {
    open({}, 0)
    expect(screen.queryByTestId('ai-generation-outcomes')).toBeNull()
  })
})
