import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { UnplacedTexts } from './UnplacedTexts'
import { UNPLACED_LABELS } from './unplacedLabels'
import { useReceivedTextsStore, type ReceivedText } from '../../../store/receivedTexts'
import { useGraphStore } from '../../../store/graphStore'

const text = (overrides: Partial<ReceivedText> = {}): Omit<ReceivedText, 'receivedAt'> => ({
  id: 'call-1',
  dialogueId: 'forge',
  reason: 'target',
  speaker: 'Grish',
  title: '',
  line: 'Payé, sans place.',
  choices: ['Adieu.'],
  costUsd: 0.02,
  ...overrides,
})

describe('UnplacedTexts', () => {
  beforeEach(() => {
    localStorage.clear()
    useReceivedTextsStore.getState().reload()
    useGraphStore.setState({ documentId: 'forge' })
  })

  it('montre les textes de la scène ouverte seulement, avec leur raison', () => {
    useReceivedTextsStore.getState().keep(text())
    useReceivedTextsStore.getState().keep(text({ id: 'call-2', dialogueId: 'autre', line: 'Ailleurs.' }))
    render(<UnplacedTexts />)
    expect(screen.getByText(UNPLACED_LABELS.title(1))).toBeInTheDocument()
    expect(screen.getByText('Payé, sans place.')).toBeInTheDocument()
    expect(screen.getByText('Adieu.')).toBeInTheDocument()
    expect(screen.getByText(/Réponse supprimée ou reliée ailleurs/)).toBeInTheDocument()
    expect(screen.queryByText('Ailleurs.')).not.toBeInTheDocument()
  })

  it('Copier met la réplique et ses réponses au presse-papiers, refus dit', async () => {
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('refus'))
    Object.assign(navigator, { clipboard: { writeText } })
    useReceivedTextsStore.getState().keep(text())
    render(<UnplacedTexts />)
    fireEvent.click(screen.getByTestId('unplaced-copy'))
    await waitFor(() => expect(screen.getByTestId('unplaced-copy')).toHaveTextContent(UNPLACED_LABELS.copied))
    expect(writeText).toHaveBeenCalledWith('Payé, sans place.\n- Adieu.')
    fireEvent.click(screen.getByTestId('unplaced-copy'))
    expect(await screen.findByText(UNPLACED_LABELS.copyFailed)).toBeInTheDocument()
  })

  it('Écarter retire le texte de l’écran et du poste', () => {
    useReceivedTextsStore.getState().keep(text())
    render(<UnplacedTexts />)
    fireEvent.click(screen.getByTestId('unplaced-dismiss'))
    expect(screen.queryByTestId('unplaced-texts')).not.toBeInTheDocument()
    useReceivedTextsStore.getState().reload()
    expect(useReceivedTextsStore.getState().texts).toEqual([])
  })
})
