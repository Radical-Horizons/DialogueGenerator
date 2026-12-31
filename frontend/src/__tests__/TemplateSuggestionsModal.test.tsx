/**
 * Tests du modal Suggestions (vide, liste, fermeture).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { TemplateSuggestionsModal } from '../components/generation/TemplateSuggestionsModal'
import type { TemplateSuggestion } from '../types/template'
import { mockViewportWidth } from '../test/mockViewportWidth'
import { networkFailure } from '../testFixtures/apiErrors'

const mockSuggest = vi.fn()

vi.mock('../api/templates', () => ({
  suggestTemplatesApi: (...args: unknown[]) => mockSuggest(...args),
}))

function item(overrides: Partial<TemplateSuggestion> = {}): TemplateSuggestion {
  return {
    source: 'prebuilt',
    id: 'confrontation',
    name: 'Confrontation',
    description: 'Desc',
    category: 'Confrontation',
    icon: '⚔️',
    score: 40,
    reasons: ['Correspond aux mots-clés du brief'],
    configuration: {
      characters: [],
      locations: [],
      region: '',
      sceneType: 'Generic',
      instructions: 'Brief',
    },
    sceneTypeHint: 'confrontation',
    ...overrides,
  }
}

const emptyRequest = {
  instructions: '',
  sceneType: '',
  characters: [] as string[],
  locations: [] as string[],
}

describe('TemplateSuggestionsModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSuggest.mockResolvedValue([])
  })

  it.each([[820, '44px'], [1440, '32px']])('à %i px, boutons de %s', async (width, minHeight) => {
    const viewport = mockViewportWidth(width)
    render(<TemplateSuggestionsModal onClose={vi.fn()} request={emptyRequest} />)
    await screen.findByTestId('suggestions-empty')
    expect(screen.getByRole('button', { name: /Fermer/ })).toHaveStyle({ minHeight })
    viewport.restore()
  })

  it('affiche l’empty state sans suggestion', async () => {
    render(
      <TemplateSuggestionsModal
        onClose={vi.fn()}
        request={emptyRequest}
      />,
    )
    expect(await screen.findByTestId('suggestions-empty')).toBeInTheDocument()
  })

  it('affiche score et raisons, sans rien proposer à charger', async () => {
    mockSuggest.mockResolvedValue([item()])
    render(
      <TemplateSuggestionsModal
        onClose={vi.fn()}
        request={{ ...emptyRequest, instructions: 'confrontation' }}
      />,
    )
    expect(await screen.findByTestId('suggestion-item')).toBeInTheDocument()
    expect(screen.getByTestId('suggestion-badge')).toHaveTextContent('Suggéré pour votre contexte')
    expect(screen.getByTestId('suggestion-score')).toHaveTextContent('40%')
    expect(screen.getByTestId('suggestion-reasons')).toHaveTextContent(
      'Correspond aux mots-clés du brief',
    )
    expect(screen.queryByRole('button', { name: /charger/i })).not.toBeInTheDocument()
  })

  it('suggestions illisibles : cause dite, « Réessayer » les relit', async () => {
    mockSuggest.mockRejectedValueOnce(networkFailure()).mockResolvedValue([item()])
    render(<TemplateSuggestionsModal onClose={vi.fn()} request={emptyRequest} />)
    expect(await screen.findByTestId('suggestions-error')).toHaveTextContent('Suggestions illisibles : serveur injoignable.')
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByTestId('suggestion-item')).toBeInTheDocument()
    expect(screen.queryByTestId('suggestions-error')).toBeNull()
  })

  it('ferme avec Escape et libelle un custom partagé', async () => {
    mockSuggest.mockResolvedValue([
      item({ source: 'custom', relation: 'team', name: 'Partagé A' }),
    ])
    const onClose = vi.fn()
    render(
      <TemplateSuggestionsModal
        onClose={onClose}
        request={{ ...emptyRequest, instructions: 'confrontation' }}
      />,
    )
    expect(await screen.findByTestId('suggestion-source')).toHaveTextContent('Partagé')
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
  })
})
