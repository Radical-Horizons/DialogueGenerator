/**
 * Tests unitaires pour PromptViewerModal (Story 1.14).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { PromptViewerModal } from './PromptViewerModal'

const defaultData = {
  raw_prompt: 'Contexte précédent:\nPNJ: Bonjour.\n\nInstructions pour la suite:\nEcris...',
  prompt_tokens: 100,
  completion_tokens: 50,
  timestamp: '2026-03-06T12:00:00Z',
  is_historical: false,
  message: 'Prompt reconstruit (contexte actuel)',
}

describe('PromptViewerModal', () => {
  const mockOnClose = vi.fn()

  beforeEach(() => {
    mockOnClose.mockClear()
    Object.assign(navigator, {
      clipboard: {
        writeText: vi.fn().mockResolvedValue(undefined),
      },
    })
  })

  it('renders nothing when isOpen is false', () => {
    render(
      <PromptViewerModal
        isOpen={false}
        data={defaultData}
        error={null}
        onClose={mockOnClose}
      />
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('renders modal with title and prompt content when open', () => {
    render(
      <PromptViewerModal
        isOpen
        data={defaultData}
        error={null}
        onClose={mockOnClose}
      />
    )
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'PROMPT RECONSTRUIT' })).toBeInTheDocument()
    // Prompt affiché en sections ou en un seul bloc ; au moins un pre contient le texte
    const pres = document.querySelectorAll('pre')
    const allPreText = Array.from(pres).map((p) => p.textContent ?? '').join(' ')
    expect(allPreText).toContain('PNJ: Bonjour.')
  })

  it('displays message when data.message is set', () => {
    render(
      <PromptViewerModal
        isOpen
        data={defaultData}
        error={null}
        onClose={mockOnClose}
      />
    )
    expect(screen.getByText('Prompt reconstruit (contexte actuel)')).toBeInTheDocument()
  })

  it('displays tokens line when prompt_tokens and completion_tokens are present', () => {
    render(
      <PromptViewerModal
        isOpen
        data={defaultData}
        error={null}
        onClose={mockOnClose}
      />
    )
    expect(screen.getByText(/Tokens : prompt 100/)).toBeInTheDocument()
    expect(screen.getByText(/completion 50/)).toBeInTheDocument()
    expect(screen.getByText(/total 150/)).toBeInTheDocument()
  })

  it('shows Copier button and copies to clipboard on click', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })
    render(
      <PromptViewerModal
        isOpen
        data={defaultData}
        error={null}
        onClose={mockOnClose}
      />
    )
    const copyBtn = screen.getByText('Copier')
    expect(copyBtn).toBeInTheDocument()
    fireEvent.click(copyBtn)
    expect(writeText).toHaveBeenCalledWith(defaultData.raw_prompt)
    expect(await screen.findByText('Copié')).toBeInTheDocument()
  })

  it('displays error when error prop is set', () => {
    render(
      <PromptViewerModal
        isOpen
        data={null}
        error="Dialogue introuvable"
        onClose={mockOnClose}
      />
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Dialogue introuvable')
  })

  it('displays loading state', () => {
    render(
      <PromptViewerModal
        isOpen
        data={null}
        error={null}
        isLoading
        onClose={mockOnClose}
      />
    )
    expect(screen.getByText('Chargement…')).toBeInTheDocument()
  })

  it('calls onClose when Fermer is clicked', () => {
    render(
      <PromptViewerModal
        isOpen
        data={defaultData}
        error={null}
        onClose={mockOnClose}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(mockOnClose).toHaveBeenCalledTimes(1)
  })

  it('displays prompt in labeled sections when section headers are present', () => {
    const dataWithSections = {
      ...defaultData,
      raw_prompt:
        'Contexte précédent:\nPNJ: Bonjour.\n\nRéponse du joueur:\nAccepter.\n\nInstructions pour la suite:\nEcris la suite.',
    }
    render(
      <PromptViewerModal
        isOpen
        data={dataWithSections}
        error={null}
        onClose={mockOnClose}
      />
    )
    expect(screen.getByText('Contexte précédent')).toBeInTheDocument()
    expect(screen.getByText('Réponse du joueur')).toBeInTheDocument()
    expect(screen.getByText('Instructions pour la suite')).toBeInTheDocument()
    expect(screen.getByText(/PNJ: Bonjour\./)).toBeInTheDocument()
    expect(screen.getByText(/Accepter\./)).toBeInTheDocument()
  })

  it('prompt envoyé : titre « envoyé », et le début avant la première section reste lisible', () => {
    render(
      <PromptViewerModal
        isOpen
        data={{
          ...defaultData,
          is_historical: true,
          message: null,
          raw_prompt: 'Fiche de Grish : forgeron nain.\n\nInstructions pour la suite:\nEcris la suite.',
        }}
        error={null}
        onClose={mockOnClose}
      />,
    )
    expect(screen.getByRole('dialog', { name: 'PROMPT ENVOYÉ AU MODÈLE' })).toBeInTheDocument()
    expect(screen.getByText(/Fiche de Grish : forgeron nain\./)).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('ÉCHAP ferme, TAB reste dans la fenêtre, le focus revient à l’ouvreur', () => {
    const outer = vi.fn()
    const modal = (isOpen: boolean) => (
      <div onKeyDown={outer}>
        <button type="button">Ouvreur</button>
        <PromptViewerModal isOpen={isOpen} data={defaultData} error={null} onClose={mockOnClose} />
      </div>
    )
    const { rerender } = render(modal(false))
    screen.getByText('Ouvreur').focus()
    rerender(modal(true))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toContainElement(document.activeElement as HTMLElement)
    screen.getByText('Copier').focus()
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' })
    expect(dialog).toContainElement(document.activeElement as HTMLElement)
    outer.mockClear()
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(mockOnClose).toHaveBeenCalledTimes(1)
    expect(outer).not.toHaveBeenCalled()
    rerender(modal(false))
    expect(screen.getByText('Ouvreur')).toHaveFocus()
  })
})
