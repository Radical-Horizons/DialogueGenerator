/**
 * Story 20.5, lot A — la route `/scene` monte l'enveloppe de la scène, sans `MainLayout` ;
 * `/` reste inchangé. Story 20.7, lot B : `/graph-editor(/:id)` redirige vers la scène.
 * Story 20.26, lot C : `/unity-dialogues` redirige vers l'Accueil des scènes.
 * Story 20.11, lot D : `/` sans section (l'ancienne page Générer) mène à la scène.
 * Story 20.15 : les sections Éditer et Graphe aussi, sauf réglage « Ancien éditeur » affiché.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { useGraphStore } from '../store/graphStore'
import { useUiLayoutStore } from '../store/uiLayoutStore'

const initialize = vi.fn().mockResolvedValue(undefined)
const authState = { initialize, isAuthenticated: true, isLoading: false, user: { role: 'writer' } }

vi.mock('../store/authStore', () => ({
  useAuthStore: Object.assign(
    (selector?: (state: typeof authState) => unknown) => (selector ? selector(authState) : authState),
    { getState: () => authState },
  ),
}))

vi.mock('../components/scene/shell/SceneShell', () => ({
  SceneShell: () => <div>scene-shell</div>,
}))

vi.mock('../utils/logging', () => ({
  initLogging: vi.fn(),
}))

vi.mock('../components/layout/MainLayout', () => ({
  MainLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

vi.mock('../components/auth/LoginForm', () => ({
  LoginForm: () => <div>login-form</div>,
}))

vi.mock('../components/layout/Dashboard', () => ({
  Dashboard: () => <div>dashboard</div>,
}))


vi.mock('../components/fiches/GddFichesPage', () => ({
  GddFichesPage: () => <div>gdd-fiches</div>,
}))

vi.mock('../components/usage/UsageDashboard', () => ({
  UsageDashboard: () => <div>usage</div>,
}))

vi.mock('../components/admin/UserManagementPanel', () => ({
  UserManagementPanel: () => <div>users</div>,
}))

vi.mock('../components/admin/AuditLogsPanel', () => ({
  AuditLogsPanel: () => <div>audit</div>,
}))

vi.mock('../components/shared', () => ({
  ToastContainer: () => null,
}))

const registeredKeys = vi.hoisted(() => new Set<string>())
vi.mock('../hooks/useKeyboardShortcuts', () => ({
  useKeyboardShortcuts: (shortcuts: Array<{ key: string }>) => {
    for (const s of shortcuts) registeredKeys.add(s.key)
  },
}))

describe('Route /scene', () => {
  beforeEach(() => {
    initialize.mockClear()
    useGraphStore.getState().resetGraph()
    useUiLayoutStore.setState({ legacyInspector: false })
  })

  it('monte l’enveloppe de la scène, hors du layout principal', async () => {
    window.history.pushState({}, '', '/scene?scene=forgeron&vue=graphe')
    const { default: App } = await import('../App')
    render(<App />)
    expect(await screen.findByText('scene-shell')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/scene')
    expect(window.location.search).toBe('?scene=forgeron&vue=graphe')
  })

  it('raccourcis globaux : ALT+N, plus jamais CTRL+1–4 (onglets du navigateur)', async () => {
    registeredKeys.clear()
    window.history.pushState({}, '', '/usage')
    const { default: App } = await import('../App')
    render(<App />)
    expect(await screen.findByText('usage')).toBeInTheDocument()
    expect(registeredKeys.has('alt+n')).toBe(true)
    for (const key of ['ctrl+1', 'ctrl+2', 'ctrl+3', 'ctrl+4', 'ctrl+n']) {
      expect(registeredKeys.has(key)).toBe(false)
    }
  })

  it('`/fiches` monte l’écran des fiches du GDD (story 20.25, lot B)', async () => {
    window.history.pushState({}, '', '/fiches?cat=lieux')
    const { default: App } = await import('../App')
    render(<App />)
    expect(await screen.findByText('gdd-fiches')).toBeInTheDocument()
    expect(screen.queryByText('scene-shell')).toBeNull()
  })

  it('`/graph-editor/:id` → `/scene?scene=<id>&vue=graphe`, sans entrée d’historique', async () => {
    window.history.pushState({}, '', '/usage')
    window.history.pushState({}, '', '/graph-editor/forgeron')
    const length = window.history.length
    const { default: App } = await import('../App')
    render(<App />)
    expect(await screen.findByText('scene-shell')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/scene')
    expect(window.location.search).toBe('?scene=forgeron&vue=graphe')
    expect(window.history.length).toBe(length)
  })

  it('`/graph-editor/:id.json` : l’id de la scène perd son extension', async () => {
    window.history.pushState({}, '', '/graph-editor/forgeron.json')
    const { default: App } = await import('../App')
    render(<App />)
    expect(await screen.findByText('scene-shell')).toBeInTheDocument()
    expect(window.location.search).toBe('?scene=forgeron&vue=graphe')
  })

  it('`/unity-dialogues` → Accueil des scènes, sans entrée d’historique (20.26 lot C)', async () => {
    window.history.pushState({}, '', '/usage')
    window.history.pushState({}, '', '/unity-dialogues')
    const length = window.history.length
    const { default: App } = await import('../App')
    render(<App />)
    expect(await screen.findByText('scene-shell')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/scene')
    expect(window.location.search).toBe('')
    expect(window.history.length).toBe(length)
  })

  it('`/graph-editor` → Accueil des scènes', async () => {
    window.history.pushState({}, '', '/graph-editor')
    const length = window.history.length
    const { default: App } = await import('../App')
    render(<App />)
    expect(await screen.findByText('scene-shell')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/scene')
    expect(window.location.search).toBe('')
    expect(window.history.length).toBe(length)
  })

  it('`/` sans dialogue ouvert → Accueil des scènes, sans entrée d’historique', async () => {
    window.history.pushState({}, '', '/usage')
    window.history.pushState({}, '', '/')
    const length = window.history.length
    const { default: App } = await import('../App')
    render(<App />)
    expect(await screen.findByText('scene-shell')).toBeInTheDocument()
    expect(screen.queryByText('dashboard')).toBeNull()
    expect(window.location.pathname).toBe('/scene')
    expect(window.location.search).toBe('')
    expect(window.history.length).toBe(length)
  })

  it('`/` avec un dialogue ouvert → sa scène, vue Script', async () => {
    useGraphStore.setState({
      dialogueMetadata: { title: 'Le forgeron', filename: 'forgeron.json', node_count: 3, edge_count: 2 },
      documentId: 'forgeron.json',
    })
    window.history.pushState({}, '', '/')
    const { default: App } = await import('../App')
    render(<App />)
    expect(await screen.findByText('scene-shell')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/scene')
    expect(window.location.search).toBe('?scene=forgeron&vue=script')
  })

  it('`/?dialogue=…` sans section → la scène de ce dialogue, vue Script', async () => {
    window.history.pushState({}, '', '/?dialogue=plis.json')
    const { default: App } = await import('../App')
    render(<App />)
    expect(await screen.findByText('scene-shell')).toBeInTheDocument()
    expect(window.location.search).toBe('?scene=plis&vue=script')
  })

  it('R9-1 : `/?section=edition&dialogue=…` → Script de la scène, sans entrée d’historique', async () => {
    window.history.pushState({}, '', '/?section=edition&dialogue=forgeron.json')
    const length = window.history.length
    const { default: App } = await import('../App')
    render(<App />)
    expect(await screen.findByText('scene-shell')).toBeInTheDocument()
    expect(screen.queryByText('dashboard')).toBeNull()
    expect(window.location.pathname).toBe('/scene')
    expect(window.location.search).toBe('?scene=forgeron&vue=script')
    expect(window.history.length).toBe(length)
  })

  it('R9-2 : `/?section=graph` sans dialogue → Accueil des scènes', async () => {
    window.history.pushState({}, '', '/?section=graph')
    const { default: App } = await import('../App')
    render(<App />)
    expect(await screen.findByText('scene-shell')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/scene')
    expect(window.location.search).toBe('')
  })

  it('réglage affiché : `/?section=graph&dialogue=…` reste sur la section Graphe de `/`', async () => {
    useUiLayoutStore.setState({ legacyInspector: true })
    useUiLayoutStore.getState().setCenterPanelTab('edition')
    window.history.pushState({}, '', '/?section=graph&dialogue=forgeron.json')
    const { default: App } = await import('../App')
    render(<App />)
    expect(await screen.findByText('dashboard')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/')
    expect(window.location.search).toBe('?section=graph&dialogue=forgeron.json')
    // Arrivée par un lien (Templates → « Arbre AB ») : la section suit l'adresse.
    expect(useUiLayoutStore.getState().centerPanelTab).toBe('graph')
  })

  it('réglage affiché : `/?section=edition` reste sur la section Éditer de `/`', async () => {
    useUiLayoutStore.setState({ legacyInspector: true })
    window.history.pushState({}, '', '/?section=edition')
    const { default: App } = await import('../App')
    render(<App />)
    expect(await screen.findByText('dashboard')).toBeInTheDocument()
    expect(useUiLayoutStore.getState().centerPanelTab).toBe('edition')
  })

  it('adresse inconnue → Accueil des scènes', async () => {
    window.history.pushState({}, '', '/nulle-part')
    const { default: App } = await import('../App')
    render(<App />)
    expect(await screen.findByText('scene-shell')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/scene')
  })
})
