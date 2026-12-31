import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import { updateLLMModel } from '../../api/llmModelsAdmin'
import { LlmModelsPanel } from './LlmModelsPanel'

vi.mock('../../api/config', () => ({
  listLLMModels: vi.fn().mockResolvedValue({
    models: [
      {
        model_identifier: 'aion-labs/aion-2.0',
        display_name: 'Aion 2.0 (OpenRouter)',
        client_type: 'openrouter',
        max_tokens: 32000,
      },
    ],
    total: 1,
  }),
}))

vi.mock('../../api/llmModelsAdmin', () => ({
  createLLMModel: vi.fn(),
  updateLLMModel: vi.fn(),
  deleteLLMModel: vi.fn(),
}))

describe('LlmModelsPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('affiche le formulaire d’ajout et la liste', async () => {
    render(
      <MemoryRouter>
        <LlmModelsPanel />
      </MemoryRouter>,
    )

    expect(screen.getByRole('form', { name: 'AJOUTER UN MODÈLE OPENROUTER' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'MODÈLES DISPONIBLES' })).toBeInTheDocument()
    expect(await screen.findByText('Aion 2.0 (OpenRouter)')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('aion-labs/aion-2.0')).toBeInTheDocument()
  })

  it('« Modifier » : un refus garde la saisie, une réussite referme la ligne', async () => {
    vi.mocked(updateLLMModel).mockRejectedValueOnce(new Error('Prix refusé')).mockResolvedValueOnce(undefined as never)
    render(
      <MemoryRouter>
        <LlmModelsPanel />
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier Aion 2.0 (OpenRouter)' }))
    const row = within(screen.getByRole('region', { name: 'MODÈLES DISPONIBLES' }))
    fireEvent.change(row.getByLabelText('Nom d’affichage'), { target: { value: 'Aion' } })
    fireEvent.click(row.getByRole('button', { name: 'Enregistrer' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(row.getByLabelText('Nom d’affichage')).toHaveValue('Aion')

    fireEvent.click(row.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(row.queryByLabelText('Nom d’affichage')).toBeNull())
    expect(updateLLMModel).toHaveBeenLastCalledWith('aion-labs/aion-2.0', { display_name: 'Aion' })
  })
})
