import { render, screen, waitFor, within } from '@testing-library/react'
import { apiRefusal } from '../../testFixtures/apiErrors'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ContextRelevancePanel } from './ContextRelevancePanel'

const mockGetNode = vi.fn()
const mockGetHistory = vi.fn()

vi.mock('../../api/llmUsage', () => ({
  getNodeContextRelevance: (...args: unknown[]) => mockGetNode(...args),
  getContextRelevanceHistory: (...args: unknown[]) => mockGetHistory(...args),
}))

const storeState = {
  documentId: 'd.json' as string | null,
  dialogueMetadata: {
    filename: 'd.json',
    title: '',
    node_count: 0,
    edge_count: 0,
  },
  selectedNodeId: 'NODE_1' as string | null,
  nodes: [{ id: 'NODE_1', position: { x: 0, y: 0 }, data: { title: 'Sous l’étal' } }],
}

vi.mock('../../store/graphStore', () => ({
  useGraphStore: (selector: (s: typeof storeState) => unknown) => selector(storeState),
}))

describe('ContextRelevancePanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    storeState.documentId = 'd.json'
    storeState.selectedNodeId = 'NODE_1'
  })

  it('affiche le score et l’avertissement si faible', async () => {
    mockGetNode.mockResolvedValue({
      dialogue_id: 'd.json',
      node_id: 'NODE_1',
      request_id: 'r1',
      score_percent: 12,
      breakdown_by_type: { characters: 10, locations: 5 },
      reflected_types: [],
      weak_types: ['characters', 'locations'],
      low_context_warning: true,
      low_threshold_percent: 30,
      method: 'keyword_overlap_v2',
      computation_ms: 2,
      computed_at: '2020-01-01T00:00:00+00:00',
      suggestions_hints: ['Enrichir les instructions'],
    })
    mockGetHistory.mockResolvedValue({
      entries: [],
      total_count: 0,
      dialogue_id: 'd.json',
    })

    render(<ContextRelevancePanel />)
    await waitFor(() => {
      expect(screen.getByTestId('context-relevance-score')).toBeInTheDocument()
    })
    expect(screen.getByTestId('context-relevance-warning')).toBeInTheDocument()
    expect(screen.getByText(/Enrichir les instructions/)).toBeInTheDocument()
    expect(screen.getByTestId('context-relevance-weak')).toHaveTextContent(/Peu ou pas repris/)
    expect(screen.getByTestId('context-relevance-score')).toHaveTextContent('Contexte repris : 12 %')
    expect(screen.getByTestId('context-relevance-panel')).not.toHaveTextContent(/keyword_overlap|\d ms/)
  })

  it('affiche un score élevé sans bandeau d’avertissement', async () => {
    mockGetNode.mockResolvedValue({
      dialogue_id: 'd.json',
      node_id: 'NODE_1',
      score_percent: 82,
      breakdown_by_type: { other: 80 },
      reflected_types: ['other'],
      weak_types: [],
      low_context_warning: false,
      low_threshold_percent: 30,
      method: 'keyword_overlap_v2',
      computation_ms: 1,
      computed_at: '2020-01-01T00:00:00+00:00',
      suggestions_hints: [],
    })
    mockGetHistory.mockResolvedValue({
      entries: [],
      total_count: 0,
      dialogue_id: 'd.json',
    })

    render(<ContextRelevancePanel />)
    await waitFor(() => {
      expect(screen.getByTestId('context-relevance-score')).toBeInTheDocument()
    })
    expect(screen.queryByTestId('context-relevance-warning')).not.toBeInTheDocument()
    expect(screen.getByTestId('context-relevance-reflected')).toHaveTextContent(/Bien repris/)
  })

  it('affiche l’historique quand présent', async () => {
    mockGetNode.mockResolvedValue({
      dialogue_id: 'd.json',
      node_id: 'NODE_1',
      score_percent: 50,
      breakdown_by_type: {},
      reflected_types: [],
      weak_types: [],
      low_context_warning: false,
      low_threshold_percent: 30,
      method: 'keyword_overlap_v2',
      computation_ms: 1,
      computed_at: '2020-01-01T00:00:00+00:00',
      suggestions_hints: [],
    })
    mockGetHistory.mockResolvedValue({
      entries: [
        {
          request_id: 'a',
          node_id: 'NODE_1',
          timestamp: '2020-01-01T10:00:00+00:00',
          score_percent: 40,
          low_context_warning: false,
          breakdown_by_type: {},
        },
        {
          request_id: 'b',
          node_id: 'NODE_9',
          timestamp: '2020-01-02T10:00:00+00:00',
          score_percent: 20,
          low_context_warning: false,
          breakdown_by_type: {},
        },
      ],
      total_count: 2,
      dialogue_id: 'd.json',
    })

    render(<ContextRelevancePanel />)
    await waitFor(() => {
      expect(screen.getByTestId('context-relevance-history-details')).toBeInTheDocument()
    })
    const historyBlock = screen.getByTestId('context-relevance-history-details')
    const summary = historyBlock.querySelector('summary') as HTMLElement
    expect(summary).toHaveTextContent('Historique (2)')
    await userEvent.click(summary)
    await waitFor(() => {
      expect(within(historyBlock).getByTestId('context-relevance-history')).toBeInTheDocument()
    })
    const [present, removed] = within(historyBlock).getAllByRole('listitem')
    expect(present).toHaveTextContent(/^01\/01\/2020 \d\d:\d\d · Sous l’étal · 40 %$/)
    expect(removed).toHaveTextContent(/^02\/01\/2020 \d\d:\d\d · Réplique supprimée · 20 %$/)
    expect(within(historyBlock).queryByTitle(/request_id/)).toBeNull()
  })

  it('rend les entrées d’historique dupliquées sans warning React key', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockGetNode.mockResolvedValue({
      dialogue_id: 'd.json',
      node_id: 'NODE_1',
      score_percent: 50,
      breakdown_by_type: {},
      reflected_types: [],
      weak_types: [],
      low_context_warning: false,
      low_threshold_percent: 30,
      method: 'keyword_overlap_v2',
      computation_ms: 1,
      computed_at: '2020-01-01T00:00:00+00:00',
      suggestions_hints: [],
    })
    mockGetHistory.mockResolvedValue({
      entries: [
        {
          request_id: 'same-request',
          node_id: 'NODE_1',
          timestamp: '2020-01-01T10:00:00+00:00',
          score_percent: 40,
          low_context_warning: false,
          breakdown_by_type: {},
        },
        {
          request_id: 'same-request',
          node_id: 'NODE_1',
          timestamp: '2020-01-01T10:00:00+00:00',
          score_percent: 42,
          low_context_warning: false,
          breakdown_by_type: {},
        },
      ],
      total_count: 2,
      dialogue_id: 'd.json',
    })

    try {
      render(<ContextRelevancePanel />)
      await waitFor(() => {
        expect(screen.getByTestId('context-relevance-history-details')).toBeInTheDocument()
      })
      const keyWarnings = consoleErrorSpy.mock.calls.filter((call) =>
        call.some((arg) => String(arg).includes('Encountered two children with the same key'))
      )
      expect(keyWarnings).toHaveLength(0)
    } finally {
      consoleErrorSpy.mockRestore()
    }
  })

  it('traite record_present false comme absence de mesure (200)', async () => {
    mockGetNode.mockResolvedValue({
      record_present: false,
      dialogue_id: 'd.json',
      node_id: 'NODE_1',
      request_id: null,
      score_percent: 0,
      breakdown_by_type: {},
      reflected_types: [],
      weak_types: [],
      low_context_warning: false,
      low_threshold_percent: 30,
      method: 'none',
      computation_ms: 0,
      computed_at: '',
      suggestions_hints: [],
    })
    mockGetHistory.mockResolvedValue({
      entries: [],
      total_count: 0,
      dialogue_id: 'd.json',
    })
    render(<ContextRelevancePanel />)
    await waitFor(() => {
      expect(
        screen.getByText(/Aucune mesure : réplique sans génération enregistrée/)
      ).toBeInTheDocument()
    })
    expect(screen.queryByTestId('context-relevance-score')).not.toBeInTheDocument()
  })

  it('affiche une erreur si l’API échoue (hors 404)', async () => {
    mockGetNode.mockRejectedValue(apiRefusal('Erreur serveur simulée'))
    mockGetHistory.mockResolvedValue({
      entries: [],
      total_count: 0,
      dialogue_id: 'd.json',
    })

    render(<ContextRelevancePanel />)
    await waitFor(() => {
      expect(screen.getByText(/Erreur serveur simulée/)).toBeInTheDocument()
    })
  })
})
