/** Formulaire de collection de l'Accueil des scènes (Story 8.5 / FR84) : charge envoyée et icônes. */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { CollectionFormDialog } from './CollectionDialogs'
import { COLLECTION_ICON_PALETTE } from './collectionIconPalette'
import type { DialogueCollection } from '../../api/collections'

const SAMPLE: DialogueCollection = {
  id: 'c1',
  name: 'Chapitre 1',
  description: null,
  icon: '📁',
  owner_id: 'writer-a',
  created_at: '2026-08-04T00:00:00+00:00',
  updated_at: '2026-08-04T00:00:00+00:00',
  dialogue_ids: ['doc-a'],
}

describe('CollectionFormDialog', () => {
  it('sans choix d’icône, la collection créée n’en porte aucune', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    const onClose = vi.fn()
    render(<CollectionFormDialog mode="create" onSubmit={onSubmit} onClose={onClose} />)

    fireEvent.change(screen.getByTestId('collection-form-name'), { target: { value: 'Nouveau' } })
    fireEvent.click(screen.getByTestId('collection-form-submit'))
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
    expect(onSubmit).toHaveBeenCalledWith({ name: 'Nouveau', description: null, icon: null })
  })

  it('choisit l’icône dans une palette, sans saisie libre', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(<CollectionFormDialog mode="create" onSubmit={onSubmit} onClose={vi.fn()} />)

    const group = screen.getByRole('radiogroup', { name: 'Icône (optionnel)' })
    expect(group.querySelector('input')).toBeNull()
    expect(screen.getAllByRole('radio')).toHaveLength(COLLECTION_ICON_PALETTE.length + 1)
    expect(screen.getByRole('radio', { name: 'Aucune icône' })).toHaveAttribute('aria-checked', 'true')

    fireEvent.click(screen.getByRole('radio', { name: 'Combat' }))
    expect(screen.getByRole('radio', { name: 'Combat' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.change(screen.getByTestId('collection-form-name'), { target: { value: 'Duels' } })
    fireEvent.click(screen.getByTestId('collection-form-submit'))
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({ name: 'Duels', description: null, icon: '⚔️' })
    })
  })

  it('conserve une icône enregistrée hors palette et permet de la retirer', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(
      <CollectionFormDialog
        mode="edit"
        collection={{ ...SAMPLE, icon: '🐉' }}
        onSubmit={onSubmit}
        onClose={vi.fn()}
      />,
    )

    expect(screen.getByRole('radio', { name: 'Icône actuelle 🐉' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('radio', { name: 'Aucune icône' }))
    fireEvent.click(screen.getByTestId('collection-form-submit'))
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({ name: 'Chapitre 1', description: null, icon: null })
    })
  })
})
