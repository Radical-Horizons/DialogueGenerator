/** Palette des pages de `MainLayout` : la même que dans une scène, avec ce que l'ancienne ouvrait. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SAMPLE_LISTING } from '../../testFixtures/sampleListing'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { searchGddFiches } from '../../api/gddFiches'
import { listUnityDialogues } from '../../api/unityDialogues'
import { useAuthStore } from '../../store/authStore'
import { useCommandPaletteStore } from '../../store/commandPaletteStore'
import { MainLayout } from './MainLayout'

vi.mock('../../api/unityDialogues', () => ({ listUnityDialogues: vi.fn() }))
vi.mock('../../api/gddFiches', () => ({ searchGddFiches: vi.fn() }))

function LocationProbe() {
  const location = useLocation()
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>
}

function signInAs(role: 'admin' | 'guest') {
  useAuthStore.setState({ user: { id: role, username: role, role, is_active: true }, isAuthenticated: true })
}

function openPaletteOn(url: '/usage' | '/admin') {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path={url} element={<MainLayout>contenu</MainLayout>} />
          <Route path="*" element={<div>ailleurs</div>} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
}

const commandLabels = () =>
  within(screen.getByRole('group', { name: 'COMMANDES' }))
    .getAllByRole('option')
    .map((option) => option.textContent?.replace('↵', ''))

describe('PagePalette', () => {
  const session = useAuthStore.getState()

  beforeEach(() => {
    signInAs('admin')
    vi.mocked(listUnityDialogues).mockResolvedValue({
      dialogues: [
        { filename: 'korga.json', file_path: '', size_bytes: 0, modified_time: '2026-12-01T09:00:00', title: 'Rencontre avec Korga' },
      ],
      total: 1, sample: SAMPLE_LISTING,
    })
    vi.mocked(searchGddFiches).mockResolvedValue({
      query: 'forge',
      total: 1,
      results: [
        { id: 'page-forge', category: 'lieux', category_label: 'Lieux', name: 'La Forge', excerpt: 'La Forge', hits: 1, in_name: true },
      ],
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    act(() => {
      useCommandPaletteStore.setState({ isOpen: false, commandSources: {} })
      useAuthStore.setState({ user: session.user, isAuthenticated: session.isAuthenticated })
    })
  })

  it('CTRL+K sur Administration : toutes les commandes hors scène', () => {
    openPaletteOn('/admin')
    expect(screen.getByRole('dialog', { name: 'Chercher, aller à, demander' })).toBeInTheDocument()
    expect(commandLabels()).toEqual([
      'Toutes les scènes',
      'Nouvelle scèneALT+N',
      'Fiches du GDD',
      "Profils d'auteur",
      'Usage et coûts',
      'RéglagesCTRL+,',
      "Ouvrir l'aideGuides et recherche",
    ])
  })

  it('sur Usage, sans la page où l’on est déjà', () => {
    openPaletteOn('/usage')
    expect(commandLabels()).not.toContain('Usage et coûts')
    expect(commandLabels()).toContain('Toutes les scènes')
  })

  it('invité : les scènes, aucun écran fermé', () => {
    signInAs('guest')
    openPaletteOn('/admin')
    expect(commandLabels()).toEqual(['Toutes les scènes'])
  })

  it('CTRL+K s’ouvre aussi quand du texte de la page est sélectionné', () => {
    // Ces pages n'ont rien à réécrire : la réserve de la scène sur une sélection n'y a pas lieu.
    vi.spyOn(window, 'getSelection').mockReturnValue({ isCollapsed: false, toString: () => '12,40 €' } as Selection)
    openPaletteOn('/usage')
    expect(screen.getByRole('dialog', { name: 'Chercher, aller à, demander' })).toBeInTheDocument()
  })

  it('« Toutes les scènes » mène à l’Accueil et ferme la palette', () => {
    openPaletteOn('/usage')
    fireEvent.click(screen.getByText('Toutes les scènes'))
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/scene$/)
    expect(useCommandPaletteStore.getState().isOpen).toBe(false)
  })

  it.each([
    ['SCÈNES', 'korga', '/scene?scene=korga&vue=graphe'],
    ['FICHES DU GDD', 'forge', '/fiches?cat=lieux&fiche=page-forge'],
  ])('%s : « %s » s’ouvre depuis Usage', async (group, query, href) => {
    openPaletteOn('/usage')
    fireEvent.change(screen.getByTestId('scene-palette-input'), { target: { value: query } })
    const found = await screen.findByRole('group', { name: group })
    fireEvent.click(within(found).getByRole('option'))
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(href))
  })
})
