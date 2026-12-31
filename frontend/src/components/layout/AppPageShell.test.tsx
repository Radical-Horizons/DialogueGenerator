/** Coque des écrans hors scène : palette et raccourcis qu'elle branche, droits de l'invité, marges sûres. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { searchGddFiches } from '../../api/gddFiches'
import { listUnityDialogues } from '../../api/unityDialogues'
import { useAuthStore } from '../../store/authStore'
import { useCommandPaletteStore } from '../../store/commandPaletteStore'
import { SAMPLE_LISTING } from '../../testFixtures/sampleListing'
import { shellSafeAreaCssVars } from '../../theme/responsiveChrome'
import { AppPageShell } from './AppPageShell'
import { AppSideColumn } from './AppSideColumn'

vi.mock('../../api/unityDialogues', () => ({ listUnityDialogues: vi.fn() }))
vi.mock('../../api/gddFiches', () => ({ searchGddFiches: vi.fn() }))

function LocationProbe() {
  const location = useLocation()
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>
}

function signInAs(role: 'admin' | 'writer' | 'guest' | null) {
  useAuthStore.setState(
    role
      ? { user: { id: role, username: role, role, is_active: true }, isAuthenticated: true }
      : { user: null, isAuthenticated: false },
  )
}

function renderAt(path: string) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route
            path={path}
            element={
              <AppPageShell
                testId="page"
                stacked={false}
                compact={false}
                home={{ label: 'TOUTES LES SCÈNES', to: '/scene' }}
                sectionLabel="Écran"
                sectionTestId="section"
                column={<AppSideColumn label="Colonne" stacked={false} />}
                status={<span>ÉTAT</span>}
              >
                contenu
              </AppPageShell>
            }
          />
          <Route path="*" element={<div>ailleurs</div>} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const pressPalette = () => fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
const pressSettings = () => fireEvent.keyDown(window, { key: ',', ctrlKey: true })
const commandLabels = () =>
  within(screen.getByRole('group', { name: 'COMMANDES' }))
    .getAllByRole('option')
    .map((option) => option.textContent?.replace('↵', ''))

describe('AppPageShell', () => {
  const session = useAuthStore.getState()

  beforeEach(() => {
    signInAs('admin')
    vi.mocked(listUnityDialogues).mockResolvedValue({
      dialogues: [
        { filename: 'korga.json', file_path: '', size_bytes: 0, modified_time: '2026-12-01T09:00:00', title: 'Rencontre avec Korga' },
      ],
      total: 1,
      sample: SAMPLE_LISTING,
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
    renderAt('/admin')
    pressPalette()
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
    renderAt('/usage')
    pressPalette()
    expect(commandLabels()).not.toContain('Usage et coûts')
    expect(commandLabels()).toContain('Toutes les scènes')
  })

  it('CTRL+K s’ouvre aussi quand du texte de la page est sélectionné', () => {
    // Hors d'une scène, rien à réécrire : la réserve de la scène sur une sélection n'y a pas lieu.
    vi.spyOn(window, 'getSelection').mockReturnValue({ isCollapsed: false, toString: () => '12,40 €' } as Selection)
    renderAt('/usage')
    pressPalette()
    expect(screen.getByRole('dialog', { name: 'Chercher, aller à, demander' })).toBeInTheDocument()
  })

  it('« Toutes les scènes » mène à l’Accueil et ferme la palette', () => {
    renderAt('/usage')
    pressPalette()
    fireEvent.click(within(screen.getByRole('group', { name: 'COMMANDES' })).getByText('Toutes les scènes'))
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/scene$/)
    expect(useCommandPaletteStore.getState().isOpen).toBe(false)
  })

  it.each([
    ['SCÈNES', 'korga', '/scene?scene=korga&vue=graphe'],
    ['FICHES DU GDD', 'forge', '/fiches?cat=lieux&fiche=page-forge'],
  ])('%s : « %s » s’ouvre depuis Usage', async (group, query, href) => {
    renderAt('/usage')
    pressPalette()
    fireEvent.change(screen.getByTestId('scene-palette-input'), { target: { value: query } })
    const found = await screen.findByRole('group', { name: group })
    fireEvent.click(within(found).getByRole('option'))
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(href))
  })

  it('CTRL+, ouvre les Réglages, sauf sur les Réglages, dont il perdrait la section', () => {
    signInAs('writer')
    const usage = renderAt('/usage')
    pressSettings()
    expect(screen.getByTestId('location')).toHaveTextContent('/reglages?section=modeles')
    usage.unmount()

    renderAt('/reglages')
    pressSettings()
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/reglages$/)
  })

  it('invité : aucun lien ni raccourci vers un écran à compte ; la palette ne mène qu’aux scènes', () => {
    signInAs('guest')
    renderAt('/login')
    expect(screen.queryByRole('navigation', { name: 'Autour des scènes' })).toBeNull()
    expect(screen.queryByRole('link', { name: '? RACCOURCIS' })).toBeNull()
    pressSettings()
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/login$/)
    pressPalette()
    expect(commandLabels()).toEqual(['Toutes les scènes'])
  })

  it('sans session : ni recherche ni CTRL+K', () => {
    signInAs(null)
    renderAt('/login')
    expect(screen.queryByTestId('scene-header-search')).toBeNull()
    pressPalette()
    expect(useCommandPaletteStore.getState().isOpen).toBe(false)
  })

  it('encoche et barre d’accueil du téléphone : marges sûres sur les quatre côtés', () => {
    renderAt('/usage')
    const inline = screen.getByTestId('page').getAttribute('style') ?? ''
    for (const name of Object.values(shellSafeAreaCssVars)) expect(inline).toContain(`var(${name})`)
  })
})
