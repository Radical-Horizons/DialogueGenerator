/**
 * Cibles de la palette depuis la story 20.26 lot C : la liste des dialogues vit dans
 * l'Accueil des scènes, un dialogue s'ouvre dans sa scène.
 */
import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { useAuthStore } from '../../store/authStore'
import { CommandPalette } from './CommandPalette'

vi.mock('../../api/context', () => ({
  listCharacters: vi.fn().mockResolvedValue({ characters: [{ name: 'Grish T’vok', data: { notion_page_id: 'page-grish' } }] }),
  listLocations: vi.fn().mockResolvedValue({ locations: [{ name: 'La Forge', data: { notion_page_id: 'page-forge' } }] }),
  listItems: vi.fn().mockResolvedValue({ items: [{ name: 'Anneau', data: {} }] }),
}))

vi.mock('../../api/unityDialogues', () => ({
  listUnityDialogues: vi.fn().mockResolvedValue({
    dialogues: [
      {
        filename: 'korga.json',
        file_path: '',
        size_bytes: 0,
        modified_time: '2026-12-01T09:00:00',
        title: 'Rencontre avec Korga',
      },
    ],
  }),
}))

function LocationProbe() {
  const location = useLocation()
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>
}

const onClose = vi.fn()

function renderPalette() {
  render(
    <MemoryRouter initialEntries={['/usage']}>
      <Routes>
        <Route path="*" element={<CommandPalette isOpen onClose={onClose} />} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>,
  )
  return { onClose }
}

describe('CommandPalette — scènes (20.26 lot C)', () => {
  it('« Aller aux scènes » mène à l’Accueil des scènes', async () => {
    const { onClose } = renderPalette()
    fireEvent.click(await screen.findByText('Aller aux scènes'))
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/scene$/)
    expect(onClose).toHaveBeenCalled()
  })

  it('un dialogue ouvre sa scène', async () => {
    renderPalette()
    fireEvent.click(await screen.findByText('Rencontre avec Korga'))
    expect(screen.getByTestId('location')).toHaveTextContent('/scene?scene=korga&vue=graphe')
  })

  it.each([
    ['Grish T’vok', '/fiches?cat=personnages&fiche=page-grish'],
    ['La Forge', '/fiches?cat=lieux&fiche=page-forge'],
    ['Anneau', '/fiches?cat=objets'],
  ])('« %s » ouvre sa fiche', async (name, href) => {
    renderPalette()
    fireEvent.click(await screen.findByText(name))
    expect(screen.getByTestId('location')).toHaveTextContent(href)
    expect(onClose).toHaveBeenCalled()
  })

  // Story 13.1 : l'usage et les coûts sont réservés aux comptes.
  it('invité : pas d’entrée vers l’usage et les coûts', async () => {
    const account = useAuthStore.getState().user
    try {
      useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true } })
      renderPalette()
      await screen.findByText('Aller aux scènes')
      expect(screen.queryByText('Aller aux Statistiques')).toBeNull()
    } finally {
      useAuthStore.setState({ user: account })
    }
  })

  // Story 20.11 lot D : `/` mène à la scène, on n'y génère plus.
  it('plus de « Générer un dialogue » ni d’« Aller au Dashboard »', async () => {
    renderPalette()
    await screen.findByText('Aller aux scènes')
    expect(screen.queryByText('Générer un dialogue')).toBeNull()
    expect(screen.queryByText('Aller au Dashboard')).toBeNull()
  })
})
