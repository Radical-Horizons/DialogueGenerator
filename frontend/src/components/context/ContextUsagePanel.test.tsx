import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ContextUsagePanel } from './ContextUsagePanel'

const mockGetUsage = vi.fn()

vi.mock('../../api/llmUsage', () => ({
  getNodeContextSectionUsage: (...args: unknown[]) => mockGetUsage(...args),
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
  selectedNodeIds: ['NODE_1'] as string[],
  nodes: [
    { id: 'NODE_1', type: 'default', position: { x: 0, y: 0 }, data: { title: 'Sous l’étal' } },
    { id: 'NODE_2', type: 'default', position: { x: 0, y: 0 }, data: { title: 'Le pont' } },
    { id: 'test-node-NODE_1-choice-0', type: 'testNode', position: { x: 0, y: 0 }, data: {} },
  ],
}

vi.mock('../../store/graphStore', () => ({
  useGraphStore: (selector: (s: typeof storeState) => unknown) => selector(storeState),
}))

const sampleReport = {
  dialogue_id: 'd.json',
  node_id: 'NODE_1',
  request_id: 'r1',
  method: 'section_keyword_overlap_v2',
  computation_ms: 1,
  computed_at: '2020-01-01T00:00:00+00:00',
  reflected_threshold_percent: 40,
  entity_groups: [
    {
      entity_type: 'characters',
      entity_label: 'Personnages',
      sections: [
        {
          section_key: 'characters|personnages|contenu',
          section_title: 'Contenu',
          excerpt: 'TokenPanelZZZ lore',
          overlap_percent: 80,
          status: 'reflected',
        },
      ],
    },
  ],
  weak_sections: [
    {
      entity_type: 'locations',
      entity_label: 'Lieux',
      section_key: 'locations|lieux|contenu',
      section_title: 'Contenu',
      excerpt: 'WeakPlaceQQQ',
      overlap_percent: 5,
      status: 'weak',
    },
  ],
  reflected_sections: [],
  weak_section_count: 1,
  reflected_section_count: 1,
  generated_plain_preview: 'TokenPanelZZZ speaks here.',
}

describe('ContextUsagePanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    storeState.documentId = 'd.json'
    storeState.selectedNodeId = 'NODE_1'
    storeState.selectedNodeIds = ['NODE_1']
  })

  it('affiche groupes, zone faible et ouvre la modal au clic section', async () => {
    mockGetUsage.mockResolvedValue(sampleReport)
    render(<ContextUsagePanel />)
    await waitFor(() => {
      expect(screen.getByTestId('context-usage-counts')).toBeInTheDocument()
    })
    expect(screen.getByTestId('context-usage-weak-zone')).toHaveTextContent(/Peu ou pas reprises/)
    expect(screen.getByTestId('context-usage-group-characters')).toBeInTheDocument()

    await userEvent.click(
      screen.getByTestId('context-usage-section-characters|personnages|contenu')
    )
    expect(screen.getByTestId('context-section-usage-modal')).toBeInTheDocument()
    expect(screen.getByTestId('context-section-usage-modal-excerpt')).toHaveTextContent('TokenPanelZZZ')
    const gen = screen.getByTestId('context-section-usage-modal-generated')
    expect(within(gen).getAllByTestId('context-usage-highlight-mark').length).toBeGreaterThan(0)
  })

  it('compare avec une autre réplique, choisie par son titre', async () => {
    mockGetUsage.mockResolvedValue(sampleReport)
    render(<ContextUsagePanel />)
    const select = await screen.findByLabelText('Autre réplique')
    expect(Array.from(select.querySelectorAll('option'), (option) => option.textContent)).toEqual(['—', 'Le pont'])

    await userEvent.selectOptions(select, 'NODE_2')
    expect(await screen.findByTestId('context-comparison-common')).toHaveTextContent('Personnages · Contenu')
    expect(mockGetUsage).toHaveBeenCalledWith('d.json', 'NODE_2')
    expect(screen.getByTestId('context-usage-panel')).not.toHaveTextContent(/NODE_|characters\|/)
  })

  it('note technique du serveur : dite en clair, seulement quand les fiches sont réunies', async () => {
    mockGetUsage.mockResolvedValue({
      ...sampleReport,
      parser_note: 'prompt_system_xml: découpeur markdown',
      entity_groups: [{ ...sampleReport.entity_groups[0], entity_type: 'other', entity_label: 'Contexte' }],
    })
    render(<ContextUsagePanel />)
    const note = await screen.findByTestId('context-usage-parser-note')
    expect(note).toHaveTextContent('Détail par fiche indisponible : les sections sont réunies sous « Contexte ».')
    expect(screen.getByTestId('context-usage-panel')).not.toHaveTextContent('prompt_system_xml')
  })

  it('traite record_present false comme absence de rapport (200)', async () => {
    mockGetUsage.mockResolvedValue({
      record_present: false,
      dialogue_id: 'd.json',
      node_id: 'NODE_1',
      request_id: null,
      method: 'none',
      computation_ms: 0,
      computed_at: '',
      reflected_threshold_percent: 40,
      entity_groups: [],
      weak_sections: [],
      reflected_sections: [],
      weak_section_count: 0,
      reflected_section_count: 0,
      generated_plain_preview: '',
    })
    render(<ContextUsagePanel />)
    await waitFor(() => {
      expect(screen.getByTestId('context-usage-missing')).toBeInTheDocument()
    })
  })

  it('affiche état 404 sans erreur réseau', async () => {
    const err = Object.assign(new Error('Not found'), {
      isAxiosError: true,
      response: { status: 404 },
    })
    mockGetUsage.mockRejectedValue(err)
    render(<ContextUsagePanel />)
    await waitFor(() => {
      expect(screen.getByTestId('context-usage-missing')).toBeInTheDocument()
    })
  })
})
