/**
 * Enveloppe d'une scène (story 20.5, lot A) : matrice d'entrée de la spec.
 * Le graphe est remplacé par un témoin : c'est l'enveloppe qui est testée ici.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createPortal } from 'react-dom'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import * as unityDialoguesAPI from '../../../api/unityDialogues'
import { useAuthStore } from '../../../store/authStore'
import { useCommandPaletteStore } from '../../../store/commandPaletteStore'
import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { useUiLayoutStore } from '../../../store/uiLayoutStore'
import type { UnityDialogueMetadata } from '../../../types/api'
import { SceneShell } from './SceneShell'

vi.mock('../../../api/unityDialogues', () => ({ listUnityDialogues: vi.fn() }))
// Barre d'état (lot B) : estimation et liste des modèles, hors sujet ici.
vi.mock('../../../api/graph', () => ({ estimateCost: vi.fn().mockRejectedValue(new Error('hors test')) }))
vi.mock('../../../api/config', () => ({ listLLMModels: vi.fn().mockResolvedValue({ models: [] }) }))

const graphEditorProps = vi.hoisted(() => ({ last: null as null | Record<string, unknown> }))
vi.mock('../../graph/GraphEditor', () => ({
  GraphEditor: (props: Record<string, unknown>) => {
    graphEditorProps.last = props
    const slot = props.sceneViewBarSlot as HTMLElement | null
    return (
      <div data-testid="graph-editor-stub" data-route={String(props.routeDialogueId)}>
        <button type="button" onClick={props.onActiveDialogueDeleted as () => void}>
          scène supprimée
        </button>
        {slot &&
          createPortal(
            <button type="button" aria-label="Actions">
              Actions ▾
            </button>,
            slot,
          )}
      </div>
    )
  },
}))
vi.mock('../SceneSheetBar', () => ({ SceneSheetBar: () => <section aria-label="Fiche de scène" /> }))
vi.mock('../../shared/CommandPalette', () => ({
  CommandPalette: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div role="dialog">Palette</div> : null),
}))
vi.mock('../../generation/GenerationOptionsModal', () => ({
  GenerationOptionsModal: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div role="dialog">Options</div> : null),
}))

const scene = (filename: string, modified_time: string, title: string, reply_count: number): UnityDialogueMetadata => ({
  filename,
  file_path: '',
  size_bytes: 0,
  modified_time,
  title,
  reply_count,
})

const SCENES = [
  scene('plis.json', '2026-11-01T09:00:00', "Rencontre dans les plis d'ossements", 11),
  scene('forgeron.json', '2026-12-02T09:00:00', 'Rencontre avec le forgeron itinérant', 19),
  scene('korga.json', '2026-10-01T09:00:00', "Rencontre initiale avec Korga l'Effritée", 1),
]

function LocationProbe() {
  const location = useLocation()
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>
}

function renderShell(entry: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/scene" element={<SceneShell />} />
          <Route path="/" element={<div>Accueil</div>} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const location = () => screen.getByTestId('location').textContent

describe('SceneShell (story 20.5, lot A)', () => {
  beforeEach(() => {
    vi.mocked(unityDialoguesAPI.listUnityDialogues).mockResolvedValue({ dialogues: SCENES, total: 3 })
    useAuthStore.setState({
      user: { id: 'w', username: 'marc', role: 'writer', is_active: true },
      isAuthenticated: true,
    })
    useGraphStore.getState().resetGraph()
    useCommandPaletteStore.getState().close()
    useGraphViewStore.setState({ routeDialogueRevert: null, documentSaved: null })
    graphEditorProps.last = null
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('ouvre la scène : en-tête, classeur trié, scène marquée, vue Graphe, graphe de cette scène', async () => {
    renderShell('/scene?scene=forgeron&vue=graphe')

    const stub = await screen.findByTestId('graph-editor-stub')
    expect(stub).toHaveAttribute('data-route', 'forgeron')
    expect(graphEditorProps.last?.mode).toBe('scene')

    expect(screen.getByTestId('scene-breadcrumb-title')).toHaveTextContent('Rencontre avec le forgeron itinérant')
    expect(screen.getByText('TOUTES LES SCÈNES')).toBeInTheDocument()

    const binder = screen.getByRole('complementary', { name: 'Classeur' })
    expect(within(binder).getByText('CLASSEUR — 3 SCÈNES')).toBeInTheDocument()
    const rows = within(binder).getAllByTestId('scene-binder-item')
    expect(rows.map((r) => r.textContent)).toEqual([
      'Rencontre avec le forgeron itinérant19 RÉPLIQUES',
      "Rencontre dans les plis d'ossements11 RÉPLIQUES",
      "Rencontre initiale avec Korga l'Effritée1 RÉPLIQUE",
    ])
    expect(rows[0]).toHaveAttribute('aria-current', 'page')
    expect(rows[1]).not.toHaveAttribute('aria-current')
    expect(within(binder).getByRole('link', { name: 'Usage et coûts' })).toHaveAttribute('href', '/usage')

    const viewNav = screen.getByRole('navigation', { name: 'Vue de la scène' })
    expect(within(viewNav).getByRole('button', { name: 'GRAPHE' })).toHaveAttribute('aria-current', 'page')
    for (const name of ['SCRIPT', 'JOUER']) {
      const tab = within(viewNav).getByRole('button', { name })
      expect(tab).toHaveAttribute('aria-disabled', 'true')
      expect(tab.getAttribute('title')).toMatch(/pas encore disponible/)
    }
    // Les commandes du graphe arrivent dans la barre de vue.
    expect(within(screen.getByTestId('scene-view-bar')).getByRole('button', { name: /^Actions/ })).toBeInTheDocument()
    expect(screen.getByRole('contentinfo', { name: 'État de la scène' })).toBeInTheDocument()
  })

  it('sans vue ou vue inconnue : vue Graphe, adresse corrigée', async () => {
    renderShell('/scene?scene=forgeron')
    await screen.findByTestId('graph-editor-stub')
    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=graphe'))
  })

  it('sans scène : classeur et invitation à choisir, aucun graphe', async () => {
    renderShell('/scene')
    expect(await screen.findByText('Choisissez une scène dans le classeur.')).toBeInTheDocument()
    expect(await screen.findAllByTestId('scene-binder-item')).toHaveLength(3)
    expect(screen.queryByTestId('graph-editor-stub')).toBeNull()
  })

  it('scène introuvable : message, classeur, graphe jamais monté (rien chargé ni enregistré)', async () => {
    renderShell('/scene?scene=disparue&vue=graphe')
    expect(await screen.findByRole('alert')).toHaveTextContent('introuvable')
    expect(screen.getAllByTestId('scene-binder-item')).toHaveLength(3)
    expect(screen.queryByTestId('graph-editor-stub')).toBeNull()
    expect(graphEditorProps.last).toBeNull()
  })

  it('changer de scène met l’adresse à jour sans recharger, même vue, et charge l’autre scène', async () => {
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')

    fireEvent.click(screen.getByRole('button', { name: /plis d'ossements/ }))

    await waitFor(() => expect(location()).toBe('/scene?scene=plis&vue=graphe'))
    expect(screen.getByTestId('graph-editor-stub')).toHaveAttribute('data-route', 'plis')
  })

  it('ALT+2 tire hors d’un champ, jamais depuis un champ ; ALT+1 et ALT+3 ne sont pas pris', async () => {
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')

    // Hors champ, le raccourci de la vue Graphe est pris (événement consommé).
    expect(fireEvent.keyDown(window, { key: 'é', code: 'Digit2', altKey: true })).toBe(false)

    const field = document.createElement('textarea')
    document.body.appendChild(field)
    field.focus()
    expect(fireEvent.keyDown(field, { key: 'é', code: 'Digit2', altKey: true })).toBe(true)
    field.remove()

    // Script et Jouer n'existent pas encore : la touche reste au navigateur.
    expect(fireEvent.keyDown(window, { key: '&', code: 'Digit1', altKey: true })).toBe(true)
    expect(fireEvent.keyDown(window, { key: '"', code: 'Digit3', altKey: true })).toBe(true)
    expect(location()).toBe('/scene?scene=forgeron&vue=graphe')
    expect(screen.getByRole('button', { name: 'GRAPHE' })).toHaveAttribute('aria-current', 'page')
  })

  it('la recherche et CTRL+K ouvrent la palette ; Réglages et CTRL+, ouvrent les options', async () => {
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')

    fireEvent.click(screen.getByRole('button', { name: /Rechercher, aller à, demander/ }))
    expect(screen.getByText('Palette')).toBeInTheDocument()
    act(() => useCommandPaletteStore.getState().close())
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(screen.getByText('Palette')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Réglages/ }))
    expect(screen.getByText('Options')).toBeInTheDocument()
  })

  it('pastille de compte : même menu que l’en-tête de `/`', async () => {
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')

    fireEvent.click(screen.getByRole('button', { name: 'Menu utilisateur marc' }))
    expect(screen.getByText('Connecté en tant que')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Changer mon mot de passe' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Déconnexion' })).toBeInTheDocument()
  })

  it('invité : « CONNEXION » au lieu de la pastille, pas de réglages', async () => {
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true } })
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')

    expect(screen.getByTestId('header-login-button')).toHaveTextContent('Connexion')
    expect(screen.queryByRole('button', { name: /Menu utilisateur/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Réglages/ })).toBeNull()

    fireEvent.keyDown(window, { key: ',', ctrlKey: true })
    expect(screen.queryByText('Options')).toBeNull()
  })

  it('invité non authentifié : même règle que la pastille, pas de réglages', async () => {
    useAuthStore.setState({ isAuthenticated: false })
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')

    expect(screen.getByTestId('header-login-button')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Réglages/ })).toBeNull()
  })

  it('ÉDITER renvoie à `/` sur ce dialogue, section Éditer', async () => {
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')

    fireEvent.click(screen.getByRole('link', { name: 'ÉDITER' }))

    expect(useUiLayoutStore.getState().centerPanelTab).toBe('edition')
    await waitFor(() => expect(location()).toBe('/?section=edition&dialogue=forgeron.json'))
  })

  it('scène chargée : fil d’Ariane = titre du document, fiche une fois, barre d’état remplie', async () => {
    useGraphStore.setState({
      documentId: 'forgeron.json',
      document: {
        title: 'Le forgeron, version écrite',
        nodes: [
          { id: 'START', line: 'Bonjour à vous, voyageuse.', choices: [{ text: 'Salut' }] },
          { id: 'node-1', line: 'Bien.' },
        ],
      },
      lastSavedAt: new Date(2026, 11, 3, 11, 24).getTime(),
      hasUnsavedChanges: false,
      isSaving: false,
      lastSaveError: null,
    })
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')

    expect(screen.getByTestId('scene-breadcrumb-title')).toHaveTextContent('Le forgeron, version écrite')
    expect(screen.getAllByRole('region', { name: 'Fiche de scène' })).toHaveLength(1)
    const footer = screen.getByRole('contentinfo', { name: 'État de la scène' })
    expect(footer).toHaveTextContent('ENREGISTRÉ · 11:24')
    expect(within(footer).getByTestId('scene-word-count')).toHaveTextContent('6 MOTS · ≈ 1 MIN')
  })

  it('TOUTES LES SCÈNES mène au classeur sans scène', async () => {
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    fireEvent.click(screen.getByRole('link', { name: 'TOUTES LES SCÈNES' }))
    await waitFor(() => expect(location()).toBe('/scene?vue=graphe'))
  })

  it("remet l'adresse sur la scène réellement affichée", async () => {
    renderShell('/scene?scene=plis&vue=graphe')
    await screen.findByTestId('graph-editor-stub')

    act(() => {
      useGraphViewStore.getState().requestRouteDialogueRevert('forgeron.json')
    })

    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=graphe'))
    expect(useGraphViewStore.getState().routeDialogueRevert).toBeNull()
  })

  it('GÉNÉRER renvoie à `/`, section Générer', async () => {
    useUiLayoutStore.getState().setCenterPanelTab('edition')
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')

    fireEvent.click(screen.getByRole('link', { name: 'GÉNÉRER' }))

    expect(useUiLayoutStore.getState().centerPanelTab).toBe('generation')
    await waitFor(() => expect(location()).toBe('/'))
  })

  it('identifiant d’adresse en casse différente : le graphe charge le nom du fichier', async () => {
    renderShell('/scene?scene=Forgeron&vue=graphe')
    expect(await screen.findByTestId('graph-editor-stub')).toHaveAttribute('data-route', 'forgeron')
  })

  it('un enregistrement relit le classeur', async () => {
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    const calls = vi.mocked(unityDialoguesAPI.listUnityDialogues).mock.calls.length

    act(() => {
      useGraphViewStore.getState().notifyDocumentSaved({ documentId: 'forgeron.json', revision: 2, source: 'graph' })
    })

    await waitFor(() =>
      expect(vi.mocked(unityDialoguesAPI.listUnityDialogues).mock.calls.length).toBeGreaterThan(calls),
    )
  })

  it('scène supprimée : l’adresse quitte la scène, le classeur se relit', async () => {
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    const calls = vi.mocked(unityDialoguesAPI.listUnityDialogues).mock.calls.length

    fireEvent.click(screen.getByRole('button', { name: 'scène supprimée' }))

    await waitFor(() => expect(location()).toBe('/scene?vue=graphe'))
    expect(await screen.findByText('Choisissez une scène dans le classeur.')).toBeInTheDocument()
    expect(vi.mocked(unityDialoguesAPI.listUnityDialogues).mock.calls.length).toBeGreaterThan(calls)
  })
})
