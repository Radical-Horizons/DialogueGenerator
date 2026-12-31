/**
 * Page d'aide `/aide` (stories 20.22 et 11.2, board `Aide`) : guide et ancre, sommaire, recherche
 * dans l'adresse, retour à l'écran quitté, téléphone, contenus refusés.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as helpAPI from '../../api/help'
import type { HelpGuide } from '../../api/help'
import { useAppearanceStore } from '../../store/appearanceStore'
import { useAskStore } from '../../store/askStore'
import { useAuthStore } from '../../store/authStore'
import { useCommandPaletteStore } from '../../store/commandPaletteStore'
import { useDrawerStore } from '../../store/drawerStore'
import { HelpPage } from './HelpPage'
import { networkFailure } from '../../testFixtures/apiErrors'

vi.mock('../../api/help', () => ({ listHelpGuides: vi.fn() }))
vi.mock('../layout/AccountMenu', () => ({ AccountMenu: () => null }))
vi.mock('../scene/discussion/AskDrawerHost', () => ({ AskDrawerHost: () => null }))
vi.mock('./helpImages', () => ({
  helpImage: (name: string) =>
    name === 'reponses' ? { width: 640, height: 300, src: { nuit: '/r-nuit.webp', papier: '/r-papier.webp' } } : null,
}))

const GUIDES: HelpGuide[] = [
  {
    id: 'premiers-pas',
    title: 'Premiers pas',
    sections: [
      { id: 'en-bref', title: 'En bref', text: 'Huit étapes.' },
      {
        id: 'ajouter-les-reponses',
        title: 'Ajouter les réponses',
        text: '1. Cliquer sur **+ Réponse**.\n2. Voir [Lancer un lot](lot-et-revue.md#lancer-un-lot).\n\n![Une réplique et deux réponses](reponses "Vue Script.")',
      },
    ],
  },
  {
    id: 'lot-et-revue',
    title: 'Lot et revue',
    sections: [
      { id: 'en-bref', title: 'En bref', text: 'Un lot écrit plusieurs suites.' },
      { id: 'lancer-un-lot', title: 'Lancer un lot', text: 'CTRL+MAJ+↵ ouvre le **tiroir**.\n\n- Choisir la portée\n- Lancer' },
      {
        id: 'refus',
        title: 'Contenus refusés',
        text: '<img src="x" onerror="alert(1)"> [dehors](https://exemple.test) [absent](absent.md) [ancre](jouer.md#x) [js](javascript:alert)\n\n![Image absente](inconnue)',
      },
      { id: 'touches', title: 'Touches', text: '| Touche | Action |\n|---|---|\n| G | Garder |' },
    ],
  },
]

const FROM = { path: '/scene?scene=lac&vue=graphe', label: 'Retour à la scène', detail: 'Le passeur du lac · Graphe' }

function mockViewport(width: number) {
  const original = window.matchMedia
  window.matchMedia = ((query: string) => {
    const min = /min-width:\s*(\d+)px/.exec(query)
    const max = /max-width:\s*(\d+)px/.exec(query)
    const matches = (!min || width >= Number(min[1])) && (!max || width <= Number(max[1])) && Boolean(min || max)
    return { matches, media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false, onchange: null }
  }) as unknown as typeof window.matchMedia
  return () => {
    window.matchMedia = original
  }
}

function renderAt(path: string, state?: unknown) {
  const [pathname, rest = ''] = path.split('?')
  const [search, hash] = rest.split('#')
  const router = createMemoryRouter(
    [
      { path: '/aide', element: <HelpPage /> },
      { path: '*', element: <p data-testid="ailleurs" /> },
    ],
    { initialEntries: [{ pathname, search: search ? `?${search}` : '', hash: hash ? `#${hash}` : '', state }] },
  )
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return router
}

function signIn(role: 'writer') {
  useAuthStore.setState({ isAuthenticated: true, user: { id: 'u', username: 'claire', role } } as never)
}

const originalScrollIntoView = Element.prototype.scrollIntoView
let restoreViewport: () => void

describe('HelpPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(helpAPI.listHelpGuides).mockResolvedValue(GUIDES)
    restoreViewport = mockViewport(1440)
    signIn('writer')
    useDrawerStore.setState({ open: null })
    useDrawerStore.getState().setAllowed('ask', true)
  })

  afterEach(() => {
    Element.prototype.scrollIntoView = originalScrollIntoView
    restoreViewport()
    useAuthStore.setState({ isAuthenticated: false, user: null } as never)
    useCommandPaletteStore.getState().close()
  })

  it('guide et section ancrée : titre, sections, liste, ancre mise en avant ; une seule requête', async () => {
    const scrolled = vi.fn()
    Element.prototype.scrollIntoView = scrolled
    renderAt('/aide?guide=lot-et-revue#lancer-un-lot')
    expect(await screen.findByRole('heading', { name: 'Lot et revue', level: 1 })).toBeInTheDocument()
    const section = screen.getByTestId('help-section-lancer-un-lot')
    expect(section).toHaveAttribute('id', 'lancer-un-lot')
    expect(section).toHaveAttribute('aria-current', 'location')
    expect(within(section).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Choisir la portée', 'Lancer'])
    expect(within(section).getByText('tiroir').tagName).toBe('STRONG')
    await waitFor(() => expect(scrolled).toHaveBeenCalled())
    expect(screen.getByTestId('help-nav-lot-et-revue')).toHaveAttribute('aria-current', 'page')
    expect(screen.getByTestId('help-breadcrumb-guide')).toHaveTextContent('Lot et revue')
    expect(helpAPI.listHelpGuides).toHaveBeenCalledTimes(1)
  })

  it('sans guide : Premiers pas, intro sans intertitre, sommaire et section lue', async () => {
    renderAt('/aide')
    expect(await screen.findByRole('heading', { name: 'Premiers pas', level: 1 })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'En bref' })).toBeNull()
    expect(screen.getByTestId('help-section-en-bref')).toHaveTextContent('Huit étapes.')
    const summary = screen.getByRole('navigation', { name: 'Dans ce guide' })
    expect(within(summary).getAllByRole('link').map((a) => a.textContent)).toEqual(['1Ajouter les réponses'])
    await waitFor(() => expect(within(summary).getByRole('link')).toHaveAttribute('aria-current', 'location'))
    expect(screen.getByRole('heading', { name: 'Ajouter les réponses', level: 2 })).toBeInTheDocument()
  })

  it('image du thème courant : change de version sans rechargement', async () => {
    const appearance = useAppearanceStore.getState().appearance
    try {
      act(() => useAppearanceStore.setState({ appearance: { ...appearance, theme: 'nuit' } }))
      renderAt('/aide')
      const image = await screen.findByRole('img', { name: 'Une réplique et deux réponses' })
      expect(image).toHaveAttribute('src', '/r-nuit.webp')
      expect(image).toHaveAttribute('loading', 'lazy')
      expect(image).toHaveAttribute('width', '640')
      act(() => useAppearanceStore.setState({ appearance: { ...appearance, theme: 'papier' } }))
      await waitFor(() => expect(image).toHaveAttribute('src', '/r-papier.webp'))
    } finally {
      act(() => useAppearanceStore.setState({ appearance }))
    }
  })

  it('liens externes, guide absent, HTML et image inconnue : du texte', async () => {
    renderAt('/aide?guide=lot-et-revue')
    const section = await screen.findByTestId('help-section-refus')
    expect(section).toHaveTextContent('<img src="x" onerror="alert(1)"> dehors absent ancre js')
    expect(section).toHaveTextContent('Image absente')
    expect(within(section).queryByRole('link')).toBeNull()
    expect(section.querySelector('img')).toBeNull()
    const table = within(screen.getByTestId('help-section-touches')).getByRole('table')
    expect(within(table).getByRole('columnheader', { name: 'Touche' })).toBeInTheDocument()
  })

  it('recherche : gardée dans l’adresse, résultat ouvert par ENTRÉE, « précédent » la rend', async () => {
    const user = userEvent.setup()
    const router = renderAt('/aide?guide=premiers-pas', { from: FROM })
    await screen.findByRole('heading', { level: 1 })
    const field = screen.getByRole('textbox', { name: "Rechercher dans l'aide" })
    await user.type(field, 'l')
    expect(screen.getByTestId('help-guide')).toBeInTheDocument()
    expect(screen.getByTestId('help-count')).toHaveTextContent('')
    await user.type(field, 'ancer')
    expect(router.state.location.search).toBe('?guide=premiers-pas&q=lancer')
    expect(screen.queryByTestId('help-guide')).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent('2 RÉSULTATS')
    expect(screen.getByTestId('help-breadcrumb-guide')).toHaveTextContent('Recherche')
    const results = screen.getAllByTestId('help-result')
    expect(results[0]).toHaveTextContent('Lancer un lot')
    expect(within(results[0]!).getAllByText('Lancer')[0]!.tagName).toBe('MARK')

    await user.type(field, '{Enter}')
    expect(router.state.location).toMatchObject({ search: '?guide=lot-et-revue', hash: '#lancer-un-lot', state: { from: FROM } })
    expect(screen.getByTestId('help-section-lancer-un-lot')).toHaveAttribute('aria-current', 'location')
    await act(() => router.navigate(-1))
    expect(screen.getAllByTestId('help-result')).toHaveLength(2)
    await user.click(screen.getByTestId('help-search-clear'))
    expect(router.state.location.search).toBe('?guide=premiers-pas')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Premiers pas')
    expect(screen.getByTestId('help-search')).toHaveFocus()
  })

  it('aucun résultat : question à l’IA pour l’écrivain, tiroir prérempli', async () => {
    const open = vi.fn()
    const realOpen = useAskStore.getState().open
    useAskStore.setState({ open })
    try {
      renderAt('/aide?q=doublage')
      expect(await screen.findByText('Aucun résultat pour « doublage ».')).toBeInTheDocument()
      expect(screen.getByRole('status')).toHaveTextContent('0 RÉSULTAT')
      await userEvent.click(screen.getByRole('button', { name: "Demander à l'IA (coût estimé avant l'envoi)" }))
      expect(open).toHaveBeenCalledWith({ mode: 'ui', text: 'doublage', screen: 'aide' })
    } finally {
      useAskStore.setState({ open: realOpen })
    }
  })

  it('aucun résultat au téléphone : pas de question à l’IA', async () => {
    signIn('writer')
    useDrawerStore.getState().setAllowed('ask', false)
    renderAt('/aide?q=doublage')
    expect(await screen.findByTestId('help-no-result')).toBeInTheDocument()
    expect(screen.queryByTestId('help-ask')).toBeNull()
  })

  it('retour : écran quitté gardé de guide en guide ; sans origine, l’Accueil', async () => {
    const user = userEvent.setup()
    const router = renderAt('/aide', { from: FROM })
    expect(await screen.findByTestId('help-return')).toHaveTextContent('‹ Retour à la scèneLe passeur du lac · Graphe')
    await screen.findByTestId('help-guide')
    await user.click(screen.getByRole('link', { name: 'Lancer un lot' }))
    expect(router.state.location.search).toBe('?guide=lot-et-revue')
    await user.click(screen.getByTestId('help-nav-premiers-pas'))
    await user.click(screen.getByTestId('help-summary-ajouter-les-reponses'))
    await user.click(screen.getByTestId('help-return'))
    expect(router.state.location.pathname + router.state.location.search).toBe(FROM.path)
  })

  it('adresse tapée : retour vers toutes les scènes', async () => {
    renderAt('/aide')
    expect(await screen.findByTestId('help-return')).toHaveTextContent('‹ Toutes les scènes')
    expect(screen.getByTestId('help-return')).toHaveAttribute('href', '/scene')
  })

  it('guides illisibles : Réessayer relit, le retour reste là', async () => {
    vi.mocked(helpAPI.listHelpGuides).mockRejectedValueOnce(networkFailure())
    renderAt('/aide', { from: FROM })
    expect(await screen.findByRole('alert')).toHaveTextContent('Guides illisibles : serveur injoignable.')
    expect(screen.getByTestId('help-return')).toHaveAttribute('href', FROM.path)
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByTestId('help-guide')).toBeInTheDocument()
  })

  it('guide hors liste blanche : le dit, sans contenu', async () => {
    renderAt('/aide?guide=SECURITY')
    expect(await screen.findByTestId('help-missing')).toHaveTextContent('Guide introuvable. En choisir un dans la liste.')
    expect(screen.queryByTestId('help-guide')).toBeNull()
  })

  it('hash mal encodé (lien tronqué) : la page s’affiche, aucune section visée', async () => {
    const scrolled = vi.fn()
    Element.prototype.scrollIntoView = scrolled
    renderAt('/aide?guide=lot-et-revue#%E0%A4%A')
    expect(await screen.findByRole('heading', { name: 'Lot et revue', level: 1 })).toBeInTheDocument()
    expect(screen.getByTestId('help-section-lancer-un-lot')).not.toHaveAttribute('aria-current')
    expect(scrolled).not.toHaveBeenCalled()
  })

  it('défilement : nouveau contenu en haut, « précédent » à la position quittée, une lettre sans effet', async () => {
    const user = userEvent.setup()
    const router = renderAt('/aide')
    await screen.findByTestId('help-guide')
    const box = screen.getByTestId('help-scroll')
    const scrollTo = (top: number) => {
      box.scrollTop = top
      fireEvent.scroll(box)
    }
    scrollTo(300)
    await user.type(screen.getByTestId('help-search'), 'l')
    expect(box.scrollTop).toBe(300)
    await user.clear(screen.getByTestId('help-search'))
    await user.click(screen.getByTestId('help-nav-lot-et-revue'))
    expect(box.scrollTop).toBe(0)
    scrollTo(120)
    await act(() => router.navigate(-1))
    expect(await screen.findByRole('heading', { name: 'Premiers pas', level: 1 })).toBeInTheDocument()
    expect(box.scrollTop).toBe(300)
    await user.type(screen.getByTestId('help-search'), 'lot')
    await screen.findByTestId('help-results')
    expect(box.scrollTop).toBe(0)
  })

  it('résultat sur l’introduction : marquée, sans section du sommaire', async () => {
    renderAt('/aide?guide=premiers-pas#en-bref')
    const intro = await screen.findByTestId('help-section-en-bref')
    expect(intro).toHaveAttribute('aria-current', 'location')
    expect(intro.style.boxShadow).toContain('inset 2px')
    expect(within(screen.getByTestId('help-summary')).queryByRole('link', { current: 'location' })).toBeNull()
  })

  it('téléphone : retour, recherche, guides et sections repliés, cibles de 44 px', async () => {
    restoreViewport()
    restoreViewport = mockViewport(375)
    const user = userEvent.setup()
    renderAt('/aide?guide=lot-et-revue', { from: FROM })
    await screen.findByTestId('help-guide')
    const nav = within(screen.getByRole('navigation', { name: 'Autour des scènes' }))
    expect(nav.getAllByRole('link').map((link) => link.getAttribute('data-testid'))).toEqual(['help-return'])
    await user.click(nav.getByRole('button', { name: 'Autres écrans' }))
    expect(nav.getByTestId('app-nav-scenes')).toHaveAttribute('href', '/scene')
    expect(nav.getByTestId('app-nav-aide')).toHaveAttribute('aria-current', 'page')
    await user.click(nav.getByRole('button', { name: 'Autres écrans' }))
    expect(nav.queryByTestId('app-nav-aide')).toBeNull()
    expect(screen.queryByTestId('help-summary')).toBeNull()
    expect(screen.getByTestId('help-search')).toHaveStyle({ height: '44px', fontSize: '16px' })
    const sections = screen.getByRole('button', { name: /Dans ce guide/ })
    expect(sections).toHaveAttribute('aria-expanded', 'false')
    await user.click(sections)
    expect(screen.getByTestId('help-summary-refus')).toHaveStyle({ minHeight: '44px' })
    await user.click(screen.getByTestId('help-summary-refus'))
    expect(screen.queryByTestId('help-summary')).toBeNull()
    await user.click(screen.getByRole('button', { name: /Tous les guides/ }))
    expect(screen.getByTestId('help-nav-premiers-pas')).toHaveStyle({ minHeight: '44px' })
  })

  it('téléphone, aide ouverte directement : un seul lien vers les scènes', async () => {
    restoreViewport()
    restoreViewport = mockViewport(375)
    const user = userEvent.setup()
    renderAt('/aide')
    await screen.findByTestId('help-guide')
    await user.click(screen.getByRole('button', { name: 'Autres écrans' }))
    expect(screen.getAllByRole('link', { name: /Toutes les scènes/ })).toHaveLength(1)
  })
})
