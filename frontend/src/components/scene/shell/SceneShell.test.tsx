/**
 * Enveloppe d'une scène (story 20.5, lot A) : matrice d'entrée de la spec.
 * Le graphe est remplacé par un témoin : c'est l'enveloppe qui est testée ici.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createPortal } from 'react-dom'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import * as unityDialoguesAPI from '../../../api/unityDialogues'
import * as documentsAPI from '../../../api/documents'
import { useAppearanceStore } from '../../../store/appearanceStore'
import { DEFAULT_APPEARANCE } from '../../../utils/appearance'
import * as batchValidationAPI from '../../../api/batchValidation'
import * as pendingValidationFocus from '../../../utils/pendingValidationFocus'
import { useNewSceneStore } from '../../../hooks/useNewScene'
import { useAuthStore } from '../../../store/authStore'
import { useCommandPaletteStore } from '../../../store/commandPaletteStore'
import { useGraphStore } from '../../../store/graphStore'
import { useReplyComparisonStore } from '../../../store/replyComparisonStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { SCRIPT_PATH_STORAGE_PREFIX, useScriptPathStore } from '../../../store/scriptPathStore'
import type { UnityDialogueMetadata } from '../../../types/api'
import type { SaveGraphResponse } from '../../../types/graph'
import { GENERAL_SHORTCUTS } from '../../shared/generalShortcuts'
import { usePlayStore } from '../../../store/playStore'
import { resetSceneHomeStore, useSceneHomeStore } from '../../../store/sceneHomeStore'
import { useSceneLotStore } from '../../../store/sceneLotStore'
import { SceneShell } from './SceneShell'
import { preloadScene, preloadSceneExtras } from './sceneParts'
import { useDiscussionStore } from '../../../store/discussionStore'
import { useAskStore } from '../../../store/askStore'
import { openAsk } from '../discussion/openAsk'
import { useVersionsDrawerStore } from '../../../store/versionsDrawerStore'
import { useEditJournalStore } from '../../../store/editJournalStore'
import * as llmUsageAPI from '../../../api/llmUsage'
import * as aiConversationsAPI from '../../../api/aiConversations'
import { SCENE_BINDER_COLLAPSED_STORAGE_KEY } from './useSceneBinderLayout'
import { useSceneFocusStore } from './useSceneFocus'
import { SCENE_RESUME_STORAGE_KEY, readSceneResume } from '../../../utils/sceneResume'
import { mockViewportWidth, type ViewportMock } from '../../../test/mockViewportWidth'

vi.mock('../../../api/unityDialogues', () => ({ listUnityDialogues: vi.fn(), deleteUnityDialogue: vi.fn() }))
vi.mock('../../../api/batchValidation', () => ({
  BATCH_VALIDATE_JOB_MIN: 20,
  batchValidateSync: vi.fn(),
  startBatchValidateJob: vi.fn(),
  getBatchValidateJob: vi.fn(),
  cancelBatchValidateJob: vi.fn(),
}))
vi.mock('../../../api/documents', () => ({ putDocument: vi.fn() }))
vi.mock('../../../api/editJournal', () => ({
  getEditJournal: vi.fn().mockResolvedValue({ journal: { entries: {} }, revision: 1 }),
  putEditJournal: vi.fn().mockResolvedValue({ revision: 2 }),
  putEditJournalKeepalive: vi.fn().mockResolvedValue(null),
}))
// Tiroir Lot (20.12 lot B) : aperçu et lot de la scène, sans réseau.
vi.mock('../../../api/sceneLots', () => ({
  previewSceneLot: vi.fn().mockReturnValue(new Promise(() => {})),
  startSceneLot: vi.fn(),
  getSceneLot: vi.fn(),
  getSceneLotForDialogue: vi.fn().mockResolvedValue(null),
  cancelSceneLot: vi.fn(),
  abandonSceneLot: vi.fn(),
}))
// Barre d'état (lot B) : estimation et liste des modèles, hors sujet ici.
vi.mock('../../../api/graph', () => ({ estimateCost: vi.fn().mockRejectedValue(new Error('hors test')) }))
vi.mock('../../../api/config', () => ({ listLLMModels: vi.fn().mockResolvedValue({ models: [] }) }))
// Barre de filtres de l'Accueil (20.26 lot B).
vi.mock('../../../api/collections', () => ({ listCollections: vi.fn().mockResolvedValue([]) }))
vi.mock('../../../api/dialogueSearch', () => ({
  searchUnityDialogues: vi.fn().mockResolvedValue({ query: '', elapsed_ms: 0, document_ids: [], total: 0 }),
}))

const graphEditorProps = vi.hoisted(() => ({ last: null as null | Record<string, unknown> }))
vi.mock('../../graph/GraphEditor', () => ({
  GraphEditor: (props: Record<string, unknown>) => {
    graphEditorProps.last = props
    const slot = props.sceneViewBarSlot as HTMLElement | null
    const bannerSlot = props.exportBannerSlot as HTMLElement | null
    return (
      <div
        data-testid="graph-editor-stub"
        data-route={String(props.routeDialogueId)}
        data-reply-count={String(props.sceneReplyCount)}
      >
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
        {bannerSlot && createPortal(<p data-testid="export-download-banner">Télécharger</p>, bannerSlot)}
      </div>
    )
  },
}))
vi.mock('../../../api/llmUsage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../api/llmUsage')>()),
  getDialogueCosts: vi.fn().mockResolvedValue({ dialogue_id: '', total_cost_eur: 0, node_count: 0, avg_cost_per_node_eur: 0, breakdown: [] }),
}))
vi.mock('../../../api/aiConversations', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../api/aiConversations')>()),
  listAIConversations: vi.fn().mockResolvedValue([]),
  previewAIConversation: vi.fn().mockReturnValue(new Promise(() => {})),
}))
vi.mock('../SceneSheetBar', () => ({ SceneSheetBar: () => <section aria-label="Fiche de scène" /> }))
vi.mock('../palette/ScenePalette', async () => {
  const { useCommandPaletteStore: store } = await import('../../../store/commandPaletteStore')
  type Command = { id: string; label: string; shortcut?: string; run: () => void }
  const ScenePalette = (props: { openSceneId: string | null; commands?: Command[]; trailingCommands?: Command[]; askScreen?: string | null }) =>
    store((s) => s.isOpen) ? (
      <div role="dialog" data-open-scene={String(props.openSceneId)} data-ask-screen={String(props.askScreen)}>
        <span>Palette</span>
        <ul aria-label="Commandes de la palette">
          {[...(props.commands ?? []), ...(props.trailingCommands ?? [])].map((c) => (
            <li key={c.id} data-shortcut={c.shortcut ?? ''} onClick={() => c.run()}>
              {c.label}
            </li>
          ))}
        </ul>
      </div>
    ) : null
  return { ScenePalette }
})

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
  return (
    <>
      <output data-testid="location">{`${location.pathname}${location.search}`}</output>
      <output data-testid="location-state">{JSON.stringify(location.state)}</output>
    </>
  )
}

function renderShell(entry: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/scene" element={<SceneShell />} />
          <Route path="/" element={<div>Accueil</div>} />
          <Route path="/reglages" element={<div>Écran Réglages</div>} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const location = () => screen.getByTestId('location').textContent

let viewport: ViewportMock

// La première ouverture, morceaux non téléchargés, est jugée par `SceneShell.parts.test.tsx`.
beforeAll(async () => {
  await Promise.all([preloadScene(), preloadSceneExtras()])
}, 120_000)

// Le mode Focus vit en mémoire de session : chaque test part sans lui.
beforeEach(() => useSceneFocusStore.setState({ active: false, block: null }))

function resetShellStores() {
  vi.mocked(unityDialoguesAPI.listUnityDialogues).mockResolvedValue({ dialogues: SCENES, total: 3 })
  useAuthStore.setState({
    user: { id: 'w', username: 'marc', role: 'writer', is_active: true },
    isAuthenticated: true,
  })
  useGraphStore.getState().resetGraph()
  useCommandPaletteStore.getState().close()
  useGraphViewStore.setState({ routeDialogueRevert: null, documentSaved: null })
  graphEditorProps.last = null
  useNewSceneStore.setState({ creating: false, error: null })
  vi.mocked(documentsAPI.putDocument).mockResolvedValue({ revision: 1 } as never)
}

describe('SceneShell (story 20.5, lot A)', () => {
  beforeEach(() => {
    window.localStorage.removeItem(SCENE_BINDER_COLLAPSED_STORAGE_KEY)
    resetSceneHomeStore()
    viewport = mockViewportWidth(1440)
    vi.mocked(unityDialoguesAPI.listUnityDialogues).mockResolvedValue({ dialogues: SCENES, total: 3 })
    useAuthStore.setState({
      user: { id: 'w', username: 'marc', role: 'writer', is_active: true },
      isAuthenticated: true,
    })
    useGraphStore.getState().resetGraph()
    useCommandPaletteStore.getState().close()
    useGraphViewStore.setState({ routeDialogueRevert: null, documentSaved: null })
    graphEditorProps.last = null
    useNewSceneStore.setState({ creating: false, error: null })
    vi.mocked(documentsAPI.putDocument).mockResolvedValue({ revision: 1 } as never)
  })

  afterEach(() => {
    viewport.restore()
    vi.clearAllMocks()
  })

  it('ouvre la scène : en-tête, classeur trié, scène marquée, vue Graphe, graphe de cette scène', async () => {
    renderShell('/scene?scene=forgeron&vue=graphe')

    const stub = await screen.findByTestId('graph-editor-stub')
    expect(stub).toHaveAttribute('data-route', 'forgeron')
    // « CHARGEMENT · 19 RÉPLIQUES » de la vue Graphe : le compte du classeur (story 20.10).
    expect(stub).toHaveAttribute('data-reply-count', '19')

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
    const aroundLinks = within(within(binder).getByRole('navigation', { name: 'Autour des scènes' })).getAllByRole('link')
    expect(aroundLinks.map((link) => link.textContent)).toEqual([
      'Fiches du GDD',
      "Profils d'auteur",
      'Usage et coûts',
      'RéglagesCTRL+,',
      'Aide',
    ])
    expect(aroundLinks[0]).toHaveAttribute('href', '/fiches')
    expect(aroundLinks[1]).toHaveAttribute('href', '/profils?section=voix')
    expect(aroundLinks[2]).toHaveAttribute('href', '/usage')
    expect(aroundLinks[3]).toHaveAttribute('href', '/reglages?section=modeles')
    expect(aroundLinks[4]).toHaveAttribute('href', '/aide')

    const viewNav = screen.getByRole('navigation', { name: 'Vue de la scène' })
    expect(within(viewNav).getByRole('button', { name: 'GRAPHE' })).toHaveAttribute('aria-current', 'page')
    expect(within(viewNav).getByRole('button', { name: 'SCRIPT' })).not.toHaveAttribute('aria-disabled')
    // Story 20.24 : la vue Jouer est livrée.
    expect(within(viewNav).getByRole('button', { name: 'JOUER' })).not.toHaveAttribute('aria-disabled')
    // Les commandes du graphe arrivent dans la barre de vue.
    expect(within(screen.getByTestId('scene-view-bar')).getByRole('button', { name: /^Actions/ })).toBeInTheDocument()
    expect(screen.getByRole('contentinfo', { name: 'État de la scène' })).toBeInTheDocument()
  })

  it('sans vue ou vue inconnue : vue Graphe, adresse corrigée', async () => {
    renderShell('/scene?scene=forgeron')
    await screen.findByTestId('graph-editor-stub')
    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=graphe'))
  })

  it('sans scène : Accueil provisoire (titre, compteur, liste), classeur, aucun graphe', async () => {
    renderShell('/scene')
    const home = await screen.findByTestId('scene-home')
    expect(within(home).getByRole('heading', { name: 'Scènes' })).toBeInTheDocument()
    expect(await within(home).findByText('3 SCÈNES · 31 RÉPLIQUES')).toBeInTheDocument()
    expect(within(home).getAllByTestId('scene-home-item')).toHaveLength(3)
    expect(within(home).getByRole('button', { name: /Nouvelle scène/ })).toBeInTheDocument()
    expect(screen.getAllByTestId('scene-binder-item')).toHaveLength(3)
    expect(screen.queryByTestId('graph-editor-stub')).toBeNull()
  })

  it('Accueil (20.26 lot B) : pied « n SUR N AFFICHÉES » ; recherche et filtres retrouvés après une scène', async () => {
    renderShell('/scene')
    const home = await screen.findByTestId('scene-home')
    const status = () => screen.getByRole('contentinfo', { name: 'État de la scène' })
    await waitFor(() => expect(within(status()).getByTestId('scene-home-shown')).toHaveTextContent('TOUTES LES SCÈNES AFFICHÉES'))

    fireEvent.change(within(home).getByTestId('scene-home-search'), { target: { value: 'korga' } })
    expect(within(home).getAllByTestId('scene-home-item')).toHaveLength(1)
    await waitFor(() => expect(within(status()).getByTestId('scene-home-shown')).toHaveTextContent('1 SUR 3 AFFICHÉES'), {
      timeout: 2000,
    })
    expect(within(home).getByTestId('scene-home-summary')).toHaveTextContent('3 SCÈNES · 31 RÉPLIQUES')

    fireEvent.click(within(home).getByTestId('scene-home-item'))
    expect(await screen.findByTestId('graph-editor-stub')).toHaveAttribute('data-route', 'korga')
    expect(within(status()).queryByTestId('scene-home-shown')).toBeNull()

    fireEvent.click(screen.getByText('TOUTES LES SCÈNES'))
    const back = await screen.findByTestId('scene-home')
    expect(within(back).getByTestId('scene-home-search')).toHaveValue('korga')
    expect(within(back).getAllByTestId('scene-home-item')).toHaveLength(1)
    await waitFor(() => expect(within(status()).getByTestId('scene-home-shown')).toHaveTextContent('1 SUR 3 AFFICHÉES'), {
      timeout: 2000,
    })
  })

  it('Accueil : clic sur une scène = ouverture en vue Graphe', async () => {
    renderShell('/scene')
    const rows = await screen.findAllByTestId('scene-home-item')
    fireEvent.click(rows[0])
    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=graphe'))
    expect(await screen.findByTestId('graph-editor-stub')).toHaveAttribute('data-route', 'forgeron')
  })

  it('aucun dialogue : Accueil vide et classeur vide disent ce qui viendra', async () => {
    vi.mocked(unityDialoguesAPI.listUnityDialogues).mockResolvedValue({ dialogues: [], total: 0 })
    renderShell('/scene')
    expect(await screen.findByRole('heading', { name: "Aucune scène pour l'instant." })).toBeInTheDocument()
    const binder = screen.getByRole('complementary', { name: 'Classeur' })
    expect(within(binder).getByText('CLASSEUR — 0 SCÈNE')).toBeInTheDocument()
    expect(within(binder).getByText("Les scènes s'afficheront ici, la plus récente en haut.")).toBeInTheDocument()
    expect(within(binder).getByRole('button', { name: 'Nouvelle scène' })).toBeInTheDocument()
  })

  it('« + » du classeur : PUT createOnly sous un id neutre, ouverture, classeur relu', async () => {
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    const calls = vi.mocked(unityDialoguesAPI.listUnityDialogues).mock.calls.length
    const plus = within(screen.getByRole('complementary', { name: 'Classeur' })).getByRole('button', {
      name: 'Nouvelle scène',
    })

    fireEvent.click(plus)
    fireEvent.click(plus)

    await waitFor(() => expect(location()).toMatch(/^\/scene\?scene=scene_[0-9a-f]{8}&vue=graphe$/))
    expect(documentsAPI.putDocument).toHaveBeenCalledTimes(1)
    const [id, body] = vi.mocked(documentsAPI.putDocument).mock.calls[0]
    expect(id).toMatch(/^scene_[0-9a-f]{8}$/)
    expect(body).toEqual({
      document: { schemaVersion: '1.2.0', title: 'Nouvelle scène', nodes: [] },
      revision: 1,
      validationMode: 'draft',
      createOnly: true,
    })
    expect(vi.mocked(unityDialoguesAPI.listUnityDialogues).mock.calls.length).toBeGreaterThan(calls)
  })

  it('bouton de l’Accueil : deux 409 de suite → message, rien d’ouvert', async () => {
    vi.mocked(documentsAPI.putDocument).mockRejectedValue(
      Object.assign(new Error('conflit'), { response: { status: 409, data: {} } }),
    )
    renderShell('/scene')
    const home = await screen.findByTestId('scene-home')
    fireEvent.click(within(home).getByRole('button', { name: /Nouvelle scène/ }))

    expect(await within(home).findByTestId('scene-home-error')).toHaveTextContent(/^Création impossible : /)
    expect(documentsAPI.putDocument).toHaveBeenCalledTimes(2)
    expect(location()).toBe('/scene?vue=graphe')
  })

  it('un ancien échec de création disparaît au changement de scène et à la sortie', async () => {
    useNewSceneStore.setState({ error: 'Création impossible : vieux' })
    const { unmount } = renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    expect(useNewSceneStore.getState().error).toBeNull()

    act(() => useNewSceneStore.setState({ error: 'Création impossible : récent' }))
    expect(await screen.findByTestId('scene-binder-error')).toHaveTextContent('récent')
    const rows = screen.getAllByTestId('scene-binder-item')
    fireEvent.click(rows[1])
    await waitFor(() => expect(location()).toBe('/scene?scene=plis&vue=graphe'))
    expect(useNewSceneStore.getState().error).toBeNull()
    expect(screen.queryByTestId('scene-binder-error')).toBeNull()

    act(() => useNewSceneStore.setState({ error: 'Création impossible : dernier' }))
    unmount()
    expect(useNewSceneStore.getState().error).toBeNull()
  })

  it('invité : ni « + » ni bouton, la lecture seule est dite', async () => {
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true } })
    renderShell('/scene')
    const home = await screen.findByTestId('scene-home')
    expect(within(home).getByText('Lecture seule : la création de scènes demande un compte.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Nouvelle scène/ })).toBeNull()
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

  it('ALT+2 tire hors d’un champ, jamais depuis un champ ; ALT+3 ouvre la vue Jouer', async () => {
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')

    // Hors champ, le raccourci de la vue Graphe est pris (événement consommé).
    expect(fireEvent.keyDown(window, { key: 'é', code: 'Digit2', altKey: true })).toBe(false)

    const field = document.createElement('textarea')
    document.body.appendChild(field)
    field.focus()
    expect(fireEvent.keyDown(field, { key: 'é', code: 'Digit2', altKey: true })).toBe(true)
    field.remove()

    // Story 20.24 : ALT+3 ouvre la vue Jouer, la partie à l'ouverture.
    expect(fireEvent.keyDown(window, { key: '"', code: 'Digit3', altKey: true })).toBe(false)
    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=jouer'))
    expect(screen.getByRole('button', { name: 'JOUER' })).toHaveAttribute('aria-current', 'page')
  })

  describe('L : lentille Technique (story 20.9 lot B)', () => {
    const openForgeron = async (view: 'graphe' | 'script' = 'graphe') => {
      useGraphStore.setState({
        documentId: 'forgeron.json',
        document: { title: 'Forgeron', nodes: [{ id: 'START', speaker: 'Grish', line: 'Bonjour.', choices: [{ text: 'Salut.' }] }] },
      })
      useGraphViewStore.setState({ sceneLens: 'texte', mechanicsPopover: null })
      renderShell(`/scene?scene=forgeron&vue=${view}`)
      await screen.findByTestId('graph-editor-stub')
    }
    const lens = () => useGraphViewStore.getState().sceneLens

    it('vue Graphe, hors champ : L bascule TECHNIQUE puis TEXTE, gardée au rechargement', async () => {
      await openForgeron()
      expect(fireEvent.keyDown(window, { key: 'l' })).toBe(false)
      expect(lens()).toBe('technique')
      expect(window.localStorage.getItem('ui.sceneLens')).toBe('technique')
      fireEvent.keyDown(window, { key: 'l', repeat: true })
      expect(lens()).toBe('technique')
      fireEvent.keyDown(window, { key: 'l' })
      expect(lens()).toBe('texte')
    })

    it('dans un champ, MAJ+L, CTRL+L : rien ; L reste à la frappe', async () => {
      await openForgeron()
      const field = document.createElement('textarea')
      document.body.appendChild(field)
      field.focus()
      expect(fireEvent.keyDown(field, { key: 'l' })).toBe(true)
      field.remove()
      expect(fireEvent.keyDown(window, { key: 'L', shiftKey: true })).toBe(true)
      expect(fireEvent.keyDown(window, { key: 'l', ctrlKey: true })).toBe(true)
      expect(lens()).toBe('texte')
    })

    it('popover de mécaniques ouvert, menu ou liste déroulée : rien', async () => {
      await openForgeron()
      useGraphViewStore.setState({ mechanicsPopover: { nodeId: 'START', choiceKey: null, owner: 'o', anchor: 'line-flag' } })
      fireEvent.keyDown(window, { key: 'l' })
      expect(lens()).toBe('texte')
      useGraphViewStore.setState({ mechanicsPopover: null })
      const trigger = document.createElement('button')
      trigger.setAttribute('aria-expanded', 'true')
      document.body.appendChild(trigger)
      trigger.focus()
      fireEvent.keyDown(trigger, { key: 'l' })
      expect(lens()).toBe('texte')
      trigger.remove()
      const menu = document.createElement('div')
      menu.setAttribute('role', 'menu')
      const item = document.createElement('button')
      menu.appendChild(item)
      document.body.appendChild(menu)
      item.focus()
      fireEvent.keyDown(item, { key: 'l' })
      expect(lens()).toBe('texte')
      menu.remove()
    })

    it('vue Script : L ne fait rien, pas de commande ; vue Graphe : « Lentille Technique » (L) dans la palette', async () => {
      await openForgeron('script')
      fireEvent.keyDown(window, { key: 'l' })
      expect(lens()).toBe('texte')
      fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
      const labels = () =>
        within(screen.getByRole('list', { name: 'Commandes de la palette' }))
          .getAllByRole('listitem')
          .map((li) => li.textContent)
      expect(labels()).not.toContain('Lentille Technique')
      useCommandPaletteStore.getState().close()

      fireEvent.keyDown(window, { key: 'é', code: 'Digit2', altKey: true })
      await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=graphe'))
      fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
      const option = within(screen.getByRole('list', { name: 'Commandes de la palette' }))
        .getAllByRole('listitem')
        .find((li) => li.textContent === 'Lentille Technique')
      expect(option).toHaveAttribute('data-shortcut', 'l')
      fireEvent.click(option as HTMLElement)
      expect(lens()).toBe('technique')
      expect(GENERAL_SHORTCUTS.flatMap((entry) => entry.keys)).toContain('l')
      // En TECHNIQUE, la même commande ramène le texte et le dit.
      act(() => useCommandPaletteStore.getState().close())
      fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
      const back = within(screen.getByRole('list', { name: 'Commandes de la palette' }))
        .getAllByRole('listitem')
        .find((li) => li.textContent === 'Lentille Texte')
      expect(back).toHaveAttribute('data-shortcut', 'l')
      fireEvent.click(back as HTMLElement)
      expect(lens()).toBe('texte')
    })
  })

  it('ALT+1 : vue Script, le graphe reste monté mais masqué ; ALT+2 y revient', async () => {
    useGraphStore.setState({
      documentId: 'forgeron.json',
      document: { title: 'Forgeron', nodes: [{ id: 'START', speaker: 'Grish', line: 'Bonjour.', choices: [{ text: 'Salut.' }] }] },
    })
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    expect(graphEditorProps.last?.sceneView).toBe('graphe')

    expect(fireEvent.keyDown(window, { key: '&', code: 'Digit1', altKey: true })).toBe(false)
    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=script'))
    expect(screen.getByRole('button', { name: 'SCRIPT' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByTestId('graph-editor-stub')).toBeInTheDocument()
    expect(screen.getByTestId('scene-graph-pane')).toHaveStyle({ display: 'none' })
    expect(graphEditorProps.last?.sceneView).toBe('script')
    expect(screen.getByRole('article', { name: 'Réplique Ouverture de Grish' })).toBeInTheDocument()
    expect(within(screen.getByTestId('scene-view-bar')).getByTestId('script-crumb')).toHaveTextContent('START › 01')
    // Les commandes du graphe restent dans la barre de vue.
    expect(within(screen.getByTestId('scene-view-bar')).getByRole('button', { name: /^Actions/ })).toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'é', code: 'Digit2', altKey: true })
    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=graphe'))
    expect(screen.getByTestId('scene-graph-pane')).toHaveStyle({ display: 'flex' })
    expect(screen.queryByTestId('script-view')).toBeNull()
  })

  it('invité : un seul bandeau au-dessus des deux vues, aucun champ ; région des toasts de la scène (20.10)', async () => {
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true }, isAuthenticated: true })
    useGraphStore.setState({
      documentId: 'forgeron.json',
      document: { title: 'Forgeron', nodes: [{ id: 'START', speaker: 'Grish', line: 'Bonjour.', choices: [{ text: 'Salut.' }] }] },
    })
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    const note = () => screen.getAllByRole('note')
    expect(note()).toHaveLength(1)
    expect(note()[0]).toHaveTextContent('LECTURE SEULE · MODE INVITÉ—Se connecter pour écrire')
    expect(within(note()[0]).getByRole('link', { name: 'Se connecter pour écrire' })).toHaveAttribute('href', '/login')
    expect(screen.getByTestId('scene-toast-region')).toBeInTheDocument()

    fireEvent.keyDown(window, { key: '&', code: 'Digit1', altKey: true })
    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=script'))
    expect(note()).toHaveLength(1)
    const opening = screen.getByRole('article', { name: 'Réplique Ouverture de Grish' })
    fireEvent.click(within(opening).getByText('Réplique vide'))
    expect(screen.queryByRole('textbox')).toBeNull()

    fireEvent.keyDown(window, { key: 'é', code: 'Digit2', altKey: true })
    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=graphe'))
    expect(note()).toHaveLength(1)
  })

  it('écrivain, document modifiable : pas de bandeau ; document non modifiable : « LECTURE SEULE » seul', async () => {
    useGraphStore.setState({ documentId: 'forgeron.json', document: { title: 'Forgeron', nodes: [] } })
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    expect(screen.queryByRole('note')).toBeNull()
    act(() => useGraphStore.setState({ canEditDocument: false }))
    expect(screen.getByRole('note')).toHaveTextContent(/^LECTURE SEULE$/)
    expect(within(screen.getByRole('note')).queryByRole('link')).toBeNull()
  })

  it('Script : CTRL+CLIC sur un bloc montre le graphe ; « aller à » aussi, un centrage seul non (lot B)', async () => {
    useGraphViewStore.getState().clearFocus()
    useGraphStore.setState({
      documentId: 'forgeron.json',
      document: { title: 'Forgeron', nodes: [{ id: 'START', speaker: 'Grish', line: 'Bonjour.', choices: [{ text: 'Salut.' }] }] },
      nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { id: 'START', speaker: 'Grish', line: 'Bonjour.' } }],
    })
    renderShell('/scene?scene=forgeron&vue=script')
    const opening = await screen.findByRole('article', { name: 'Réplique Ouverture de Grish' })
    // Absente du graphe, la réplique n'a pas de champ à lire : le CTRL+CLIC vise l'en-tête du bloc.
    fireEvent.click(within(opening).getByText('Grish'), { ctrlKey: true })
    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=graphe'))
    expect(useGraphStore.getState().selectedNodeId).toBe('START')
    // Le canvas (ici un bouchon) sert la demande une fois affiché.
    expect(useGraphViewStore.getState().focusQueue).toEqual(['START'])
    useGraphViewStore.getState().clearFocus()

    fireEvent.keyDown(window, { key: '&', code: 'Digit1', altKey: true })
    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=script'))
    // Un centrage seul (erreur d'enregistrement, validation) ne change pas de vue.
    act(() => useGraphViewStore.getState().focusNode('START'))
    expect(location()).toBe('/scene?scene=forgeron&vue=script')
    useGraphViewStore.getState().clearFocus()
    // « Aller à » depuis la palette ou PROBLÈMES : vue Graphe.
    act(() => useGraphViewStore.getState().requestRevealGraph())
    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=graphe'))
  })

  it('Script : CTRL+CLIC sur une réplique absente du graphe montre la vue Graphe seule', async () => {
    useGraphViewStore.getState().clearFocus()
    useGraphStore.setState({
      documentId: 'forgeron.json',
      document: { title: 'Forgeron', nodes: [{ id: 'START', speaker: 'Grish', line: 'Bonjour.', choices: [{ text: 'Salut.' }] }] },
      nodes: [],
    })
    renderShell('/scene?scene=forgeron&vue=script')
    const opening = await screen.findByRole('article', { name: 'Réplique Ouverture de Grish' })
    // Absente du graphe, la réplique n'a pas de champ à lire : le CTRL+CLIC vise l'en-tête du bloc.
    fireEvent.click(within(opening).getByText('Grish'), { ctrlKey: true })
    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=graphe'))
    expect(useGraphViewStore.getState().focusQueue).toEqual([])
  })

  it('Script : la palette propose « Suite vide suivante » (TAB)', async () => {
    useGraphStore.setState({
      documentId: 'forgeron.json',
      document: { title: 'Forgeron', nodes: [{ id: 'START', speaker: 'Grish', line: 'Bonjour.', choices: [{ text: 'Salut.' }] }] },
    })
    renderShell('/scene?scene=forgeron&vue=script')
    await screen.findByTestId('script-view')
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    const option = within(screen.getByRole('list', { name: 'Commandes de la palette' }))
      .getAllByRole('listitem')
      .find((li) => li.textContent?.startsWith('Suite vide suivante'))
    expect(option).toHaveAttribute('data-shortcut', 'tab')
    fireEvent.click(option as HTMLElement)
    expect(await screen.findByTestId('script-tab-banner')).toHaveTextContent('1 / 1')
    expect(GENERAL_SHORTCUTS.flatMap((entry) => entry.keys)).toEqual(expect.arrayContaining(['tab', 'ctrl+clic']))
  })

  it('la recherche et CTRL+K ouvrent la palette ; le lien Réglages du classeur mène à `/reglages`', async () => {
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')

    fireEvent.click(screen.getByRole('button', { name: /^Rechercher, aller à, demander…\s?CTRL\+K$/ }))
    expect(screen.getByText('Palette')).toBeInTheDocument()
    act(() => useCommandPaletteStore.getState().close())
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(screen.getByText('Palette')).toBeInTheDocument()
    act(() => useCommandPaletteStore.getState().close())

    const link = screen.getByRole('link', { name: /Réglages/ })
    expect(link).toHaveAttribute('href', '/reglages?section=modeles')
    fireEvent.click(link)
    await waitFor(() => expect(location()).toBe('/reglages?section=modeles'))
    expect(screen.getByText('Écran Réglages')).toBeInTheDocument()
  })

  it('CTRL+, ouvre l’écran Réglages sur Modèles et budget', async () => {
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')

    fireEvent.keyDown(window, { key: ',', ctrlKey: true })
    await waitFor(() => expect(location()).toBe('/reglages?section=modeles'))
  })

  it.each([
    ['CTRL+,', () => fireEvent.keyDown(window, { key: ',', ctrlKey: true })],
    ['le lien du classeur', () => fireEvent.click(screen.getByTestId('scene-binder-settings'))],
  ])('%s : on part aussitôt vers les Réglages, l’enregistrement se fait au démontage du graphe', async (_label, open) => {
    // Story 20.27 lot B : une seule voie pour toutes les sorties, `useDialogueLoader` au démontage
    // (`useDialogueLoader.leaveScene.test.ts`) ; plus de garde lien par lien.
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    const saveDialogue = vi.fn(async () => ({}) as SaveGraphResponse)
    act(() => {
      useGraphStore.setState({ hasUnsavedChanges: true, documentId: 'forgeron.json', clientSeq: 7, saveDialogue })
    })

    open()
    await waitFor(() => expect(location()).toBe('/reglages?section=modeles'))
    expect(saveDialogue).not.toHaveBeenCalled()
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
    expect(screen.queryByRole('link', { name: /Réglages|Usage/ })).toBeNull()

    fireEvent.keyDown(window, { key: ',', ctrlKey: true })
    expect(location()).toBe('/scene?scene=forgeron&vue=graphe')
  })

  it('invité non authentifié : même règle que la pastille, pas de réglages', async () => {
    useAuthStore.setState({ isAuthenticated: false })
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')

    expect(screen.getByTestId('header-login-button')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Réglages/ })).toBeNull()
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
      nodes: [
        {
          id: 'START',
          type: 'dialogueNode',
          position: { x: 0, y: 0 },
          data: { line: 'Bonjour à vous, voyageuse.', choices: [{ text: 'Salut' }] },
        },
        { id: 'node-1', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { line: 'Bien.' } },
      ],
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

  // Story 20.11 lot D : la page Générer est partie, on génère dans la scène.
  it('la barre de vue n’offre plus de lien GÉNÉRER', async () => {
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')

    expect(screen.queryByRole('link', { name: 'GÉNÉRER' })).toBeNull()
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
      useGraphViewStore.getState().notifyDocumentSaved({ documentId: 'forgeron.json', revision: 2 })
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
    expect(await screen.findByTestId('scene-home')).toBeInTheDocument()
    expect(vi.mocked(unityDialoguesAPI.listUnityDialogues).mock.calls.length).toBeGreaterThan(calls)
  })
})

describe('SceneShell — classeur en rail et en tiroir, CTRL+\\ (story 20.5, lot D)', () => {
  beforeEach(() => {
    window.localStorage.removeItem(SCENE_BINDER_COLLAPSED_STORAGE_KEY)
    resetShellStores()
    useGraphStore.setState({ documentId: 'forgeron.json', document: { title: 'Forgeron', nodes: [] } })
  })

  afterEach(() => {
    viewport.restore()
    window.localStorage.removeItem(SCENE_BINDER_COLLAPSED_STORAGE_KEY)
    vi.clearAllMocks()
  })

  const pressFocus = (target: Window | Element = window) =>
    fireEvent.keyDown(target, { key: '\\', code: 'Backslash', ctrlKey: true })

  it('bureau 1440 : classeur 252 px ; « Replier » → rail ; rechargement → rail', async () => {
    viewport = mockViewportWidth(1440)
    const { unmount } = renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    expect(screen.getByTestId('scene-binder')).toHaveStyle({ width: '252px' })
    expect(screen.queryByTestId('scene-binder-rail')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Replier le classeur' }))
    const rail = screen.getByTestId('scene-binder-rail')
    expect(rail).toHaveStyle({ width: '48px' })
    expect(within(rail).getByRole('button', { name: 'Ouvrir le classeur' })).toBeInTheDocument()
    expect(within(rail).getByRole('button', { name: 'Nouvelle scène' })).toBeInTheDocument()
    expect(screen.queryByTestId('scene-binder')).toBeNull()
    expect(window.localStorage.getItem(SCENE_BINDER_COLLAPSED_STORAGE_KEY)).toBe('1')

    unmount()
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    expect(screen.getByTestId('scene-binder-rail')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le classeur' }))
    expect(screen.getByTestId('scene-binder')).toBeInTheDocument()
    expect(window.localStorage.getItem(SCENE_BINDER_COLLAPSED_STORAGE_KEY)).toBeNull()
  })

  it('invité : le rail n’a pas de « + »', async () => {
    viewport = mockViewportWidth(1100)
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true } })
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    const rail = screen.getByTestId('scene-binder-rail')
    expect(within(rail).queryByRole('button', { name: 'Nouvelle scène' })).toBeNull()
  })

  it('portable 1100 : rail ; « Ouvrir » → classeur pour la session ; à 1300 la préférence mémorisée', async () => {
    window.localStorage.setItem(SCENE_BINDER_COLLAPSED_STORAGE_KEY, '1')
    viewport = mockViewportWidth(1100)
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    expect(screen.getByTestId('scene-binder-rail')).toBeInTheDocument()
    expect(screen.queryByTestId('scene-header-binder')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le classeur' }))
    expect(screen.getByTestId('scene-binder')).toBeInTheDocument()
    // Sous 1280 px, ouvrir ne touche pas à la préférence du bureau.
    expect(window.localStorage.getItem(SCENE_BINDER_COLLAPSED_STORAGE_KEY)).toBe('1')

    act(() => viewport.setWidth(1300))
    expect(screen.getByTestId('scene-binder-rail')).toBeInTheDocument()

    act(() => viewport.setWidth(1100))
    // L'ouverture de session s'est perdue au changement de palier.
    expect(screen.getByTestId('scene-binder-rail')).toBeInTheDocument()
  })

  it('tablette 900 : ni classeur ni rail ; « Classeur » → tiroir ; ÉCHAP → fermé, focus sur « Classeur »', async () => {
    viewport = mockViewportWidth(900)
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    expect(screen.queryByTestId('scene-binder')).toBeNull()
    expect(screen.queryByTestId('scene-binder-rail')).toBeNull()

    const button = screen.getByTestId('scene-header-binder')
    expect(button).toHaveTextContent('CLASSEUR')
    expect(button).toHaveStyle({ height: '44px' })
    fireEvent.click(button)

    const drawer = screen.getByRole('dialog', { name: 'Classeur' })
    expect(drawer).toHaveAttribute('aria-modal', 'true')
    expect(drawer.contains(document.activeElement)).toBe(true)
    expect(within(drawer).getAllByTestId('scene-binder-item')[0]).toHaveStyle({ minHeight: '44px' })
    expect(button).toHaveAttribute('aria-expanded', 'true')

    fireEvent.keyDown(document.activeElement ?? window, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Classeur' })).toBeNull()
    expect(document.activeElement).toBe(button)
  })

  it('tiroir : le voile et le choix d’une scène le ferment', async () => {
    viewport = mockViewportWidth(900)
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')

    fireEvent.click(screen.getByTestId('scene-header-binder'))
    fireEvent.click(screen.getByTestId('scene-binder-scrim'))
    expect(screen.queryByRole('dialog', { name: 'Classeur' })).toBeNull()

    fireEvent.click(screen.getByTestId('scene-header-binder'))
    const drawer = screen.getByRole('dialog', { name: 'Classeur' })
    fireEvent.click(within(drawer).getByRole('button', { name: /plis d'ossements/ }))
    expect(screen.queryByRole('dialog', { name: 'Classeur' })).toBeNull()
    await waitFor(() => expect(location()).toBe('/scene?scene=plis&vue=graphe'))
  })

  it('tiroir : TAB et MAJ+TAB restent dans le tiroir', async () => {
    viewport = mockViewportWidth(900)
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    fireEvent.click(screen.getByTestId('scene-header-binder'))
    const drawer = screen.getByRole('dialog', { name: 'Classeur' })
    const focusables = Array.from(
      drawer.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'),
    )
    expect(focusables.length).toBeGreaterThan(2)
    const first = focusables[0]
    const last = focusables[focusables.length - 1]
    expect(document.activeElement).toBe(first)

    last.focus()
    fireEvent.keyDown(last, { key: 'Tab' })
    expect(document.activeElement).toBe(first)

    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(last)

    // Focus échappé (clic ailleurs) : TAB le ramène dans le tiroir.
    screen.getByTestId('scene-header-binder').focus()
    fireEvent.keyDown(document.activeElement ?? window, { key: 'Tab' })
    expect(drawer.contains(document.activeElement)).toBe(true)
  })

  it('téléphone 375 : recherche en icône (nom inchangé), barre d’état réduite, barre de vue qui défile', async () => {
    viewport = mockViewportWidth(375)
    useGraphStore.setState({
      document: { title: 'Forgeron', nodes: [{ id: 'START', line: 'Bonjour.' }] },
      lastSavedAt: Date.now(),
    })
    renderShell('/scene?scene=forgeron&vue=script')
    await screen.findByTestId('graph-editor-stub')

    const search = screen.getByRole('button', { name: /^Rechercher, aller à, demander… CTRL\+K$/ })
    expect(search).not.toHaveTextContent('Rechercher')
    fireEvent.click(search)
    expect(screen.getByText('Palette')).toBeInTheDocument()

    const footer = screen.getByRole('contentinfo', { name: 'État de la scène' })
    expect(footer).toHaveTextContent('ENREGISTRÉ')
    expect(within(footer).getByTestId('scene-health-button')).toBeInTheDocument()
    expect(within(footer).getByTestId('scene-model-button')).toBeInTheDocument()
    expect(within(footer).getByRole('button', { name: '? RACCOURCIS' })).toHaveTextContent(/^\?$/)
    expect(within(footer).queryByTestId('scene-context-count')).toBeNull()
    expect(within(footer).queryByTestId('scene-word-count')).toBeNull()
    expect(within(footer).queryByTestId('scene-tokens-per-reply')).toBeNull()

    expect(footer).toHaveStyle({ height: '44px' })

    expect(screen.getByTestId('scene-view-bar-row')).toHaveStyle({ overflowX: 'auto', minHeight: '44px' })
    expect(screen.getByTestId('scene-header-binder')).toBeInTheDocument()
  })

  it('téléphone 375, scène ouverte (story 20.18 lot A, board `Mobile`) : ‹, titre, recherche et ⋯ à 44 ; onglets en grille', async () => {
    viewport = mockViewportWidth(375)
    useGraphStore.setState({
      document: { title: 'Forgeron', nodes: [{ id: 'START', line: 'Bonjour.' }] },
      lastSavedAt: Date.now(),
    })
    renderShell('/scene?scene=forgeron&vue=script')
    await screen.findByTestId('graph-editor-stub')

    const header = screen.getByTestId('scene-header')
    const home = within(header).getByRole('link', { name: 'Toutes les scènes' })
    expect(home).toHaveStyle({ width: '44px', height: '44px' })
    expect(within(header).getByTestId('scene-breadcrumb-title')).toHaveTextContent('Forgeron')
    expect(within(header).getByTestId('scene-header-search')).toHaveStyle({ width: '44px', height: '44px' })
    // ⋯ prend la place de CLASSEUR et ouvre le même tiroir.
    const more = within(header).getByRole('button', { name: "Plus d'actions" })
    expect(more).toHaveStyle({ width: '44px', height: '44px' })
    expect(more).not.toHaveTextContent('CLASSEUR')
    // Board `Mobile` : ni marque ni compte, la recherche et ⋯ seuls à côté du titre.
    expect(within(header).getAllByRole('button')).toEqual([within(header).getByTestId('scene-header-search'), more])
    fireEvent.click(more)
    expect(screen.getByRole('dialog', { name: 'Classeur' })).toBeInTheDocument()
    fireEvent.keyDown(document.activeElement ?? window, { key: 'Escape' })
    expect(document.activeElement).toBe(more)

    const tabs = within(screen.getByRole('navigation', { name: 'Vue de la scène' })).getAllByRole('button')
    expect(tabs.map((tab) => tab.textContent)).toEqual(['SCRIPT', 'GRAPHE', 'JOUER'])
    expect(screen.getByRole('navigation', { name: 'Vue de la scène' })).toHaveStyle({
      display: 'grid',
      gridTemplateColumns: '1fr 1fr 1fr',
    })
    for (const tab of tabs) expect(tab).toHaveStyle({ height: '42px' })

    fireEvent.click(home)
    await screen.findByTestId('scene-home')
  })

  it('téléphone 375, rangée de commandes (story 20.18 lot B) : aucun bouton ne rétrécit, le fil garde de quoi se lire', async () => {
    viewport = mockViewportWidth(375)
    useGraphStore.setState({
      document: { title: 'Forgeron', nodes: [{ id: 'START', line: 'Bonjour.' }] },
      lastSavedAt: Date.now(),
    })
    renderShell('/scene?scene=forgeron&vue=script')
    await screen.findByTestId('graph-editor-stub')
    const row = screen.getByTestId('scene-view-bar-row')
    expect(row).toHaveStyle({ overflowX: 'auto' })
    expect(within(row).getByTestId('scene-view-bar-crumb')).toHaveStyle({ minWidth: '64px' })
    const controls = [...within(row).queryAllByRole('button'), ...within(row).queryAllByRole('link')]
    expect(controls.length).toBeGreaterThan(0)
    for (const control of controls) {
      expect([control.textContent, control.style.textOverflow]).not.toEqual([control.textContent, 'ellipsis'])
      // Le contrôle, ou l'emplacement qui le porte dans la rangée, ne rétrécit jamais.
      let item: HTMLElement = control
      while (item.parentElement && item.parentElement !== row) item = item.parentElement
      expect([control.textContent, item.style.flexShrink]).toEqual([control.textContent, '0'])
    }
  })

  it('téléphone 375, vue Graphe : la barre d’état dit « GRAPHE · LECTURE AU TÉLÉPHONE » ; à 900 l’en-tête de tablette revient', async () => {
    viewport = mockViewportWidth(375)
    useGraphStore.setState({
      document: { title: 'Forgeron', nodes: [{ id: 'START', line: 'Bonjour.' }] },
      lastSavedAt: Date.now(),
    })
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    const footer = screen.getByRole('contentinfo', { name: 'État de la scène' })
    expect(within(footer).getByTestId('scene-graph-phone-notice')).toHaveTextContent('GRAPHE · LECTURE AU TÉLÉPHONE')

    act(() => viewport.setWidth(900))
    expect(screen.queryByTestId('scene-graph-phone-notice')).toBeNull()
    expect(screen.getByTestId('scene-header-binder')).toHaveTextContent('CLASSEUR')
    expect(screen.queryByRole('link', { name: 'Toutes les scènes' })).toBeNull()
  })

  it('CTRL+\\ à 1440 (story 20.16) : classeur et fiche masqués, en-tête à 0,4, barre réduite ; de nouveau → tout revient ; aussi depuis un champ', async () => {
    viewport = mockViewportWidth(1440)
    useGraphStore.setState({ lastSavedAt: Date.now() })
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    expect(screen.getByRole('region', { name: 'Fiche de scène' })).toBeInTheDocument()

    expect(pressFocus()).toBe(false)
    expect(screen.queryByTestId('scene-binder')).toBeNull()
    expect(screen.queryByTestId('scene-binder-rail')).toBeNull()
    expect(screen.queryByRole('region', { name: 'Fiche de scène' })).toBeNull()
    expect(screen.getByTestId('scene-header')).toHaveStyle({ opacity: '0.4' })
    expect(screen.getByTestId('scene-focus-status')).toHaveTextContent('FOCUS · ÉCHAP POUR SORTIR')
    expect(screen.queryByTestId('scene-gesture-hint')).toBeNull()
    expect(screen.getByTestId('scene-word-count')).toBeInTheDocument()
    expect(screen.getByTestId('scene-shortcuts-button')).toBeInTheDocument()
    // Le repli du mode Focus n'est pas une préférence.
    expect(window.localStorage.getItem(SCENE_BINDER_COLLAPSED_STORAGE_KEY)).toBeNull()

    const field = document.createElement('textarea')
    document.body.appendChild(field)
    field.focus()
    pressFocus(field)
    field.remove()
    expect(screen.getByTestId('scene-binder')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Fiche de scène' })).toBeInTheDocument()
    expect(screen.getByTestId('scene-header')).toHaveStyle({ opacity: '1' })
    expect(screen.queryByTestId('scene-focus-status')).toBeNull()
  })

  it('CTRL+\\ sans code de touche (clavier virtuel) : le caractère suffit ; avec ALTGR, non', async () => {
    viewport = mockViewportWidth(1440)
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    fireEvent.keyDown(window, { key: '\\', code: 'Digit8', ctrlKey: true, altKey: true })
    expect(screen.getByTestId('scene-binder')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: '\\', ctrlKey: true })
    expect(screen.queryByTestId('scene-binder')).toBeNull()
  })

  it('story 20.16 : ÉCHAP dans un champ ne sort pas du Focus ; ÉCHAP hors champ en sort', async () => {
    viewport = mockViewportWidth(1440)
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    pressFocus()
    const field = document.createElement('textarea')
    document.body.appendChild(field)
    field.focus()
    fireEvent.keyDown(field, { key: 'Escape' })
    expect(useSceneFocusStore.getState().active).toBe(true)
    field.remove()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(useSceneFocusStore.getState().active).toBe(false)
    expect(screen.getByTestId('scene-binder')).toBeInTheDocument()
  })

  it('story 20.16 : ÉCHAP pris par un popover de la barre d’état ferme le popover, pas le Focus', async () => {
    viewport = mockViewportWidth(1440)
    useGraphStore.setState({ lastSavedAt: Date.now() })
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    pressFocus()
    fireEvent.click(screen.getByTestId('scene-shortcuts-button'))
    expect(screen.getByRole('dialog', { name: 'Raccourcis' })).toBeInTheDocument()
    fireEvent.keyDown(document.activeElement ?? window, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Raccourcis' })).toBeNull()
    expect(useSceneFocusStore.getState().active).toBe(true)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(useSceneFocusStore.getState().active).toBe(false)
  })

  it('story 20.16 : sans scène ouverte (Accueil), CTRL+\\ ne pose aucun Focus et ÉCHAP n’est pas pris', async () => {
    viewport = mockViewportWidth(1440)
    renderShell('/scene')
    await screen.findByTestId('scene-home')
    expect(pressFocus()).toBe(true)
    expect(useSceneFocusStore.getState().active).toBe(false)
    act(() => useSceneFocusStore.setState({ active: true, block: null }))
    expect(fireEvent.keyDown(window, { key: 'Escape' })).toBe(true)
    expect(useSceneFocusStore.getState().active).toBe(true)
  })

  it('CTRL+\\ maintenu (répétition) : un seul basculement', async () => {
    viewport = mockViewportWidth(1440)
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    pressFocus()
    fireEvent.keyDown(window, { key: '\\', code: 'Backslash', ctrlKey: true, repeat: true })
    expect(screen.queryByTestId('scene-binder')).toBeNull()
  })

  it('« ? RACCOURCIS » liste CTRL+\\', async () => {
    viewport = mockViewportWidth(1440)
    useGraphStore.setState({ lastSavedAt: Date.now() })
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    fireEvent.click(screen.getByTestId('scene-shortcuts-button'))
    const help = screen.getByRole('dialog', { name: 'Raccourcis' })
    expect(within(help).getByText('CTRL+\\')).toBeInTheDocument()
    expect(within(help).getByText(/^Mode focus/)).toBeInTheDocument()
    // Groupée par contexte, cherchable.
    expect(within(help).getByRole('region', { name: 'Revue en série' })).toBeInTheDocument()
    expect(within(help).getByRole('searchbox', { name: 'Chercher un raccourci' })).toBeInTheDocument()
  })

  it('story 20.14 : « ? » hors d’un champ ouvre l’aide ; dans un champ, c’est un caractère', async () => {
    viewport = mockViewportWidth(1440)
    useGraphStore.setState({ lastSavedAt: Date.now() })
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    const field = document.createElement('textarea')
    document.body.append(field)
    field.focus()
    fireEvent.keyDown(field, { key: '?', code: 'Comma', shiftKey: true })
    expect(screen.queryByRole('dialog', { name: 'Raccourcis' })).toBeNull()
    field.remove()
    fireEvent.keyDown(window, { key: '?', code: 'Comma', shiftKey: true })
    expect(screen.getByRole('dialog', { name: 'Raccourcis' })).toBeInTheDocument()
  })

  it('story 20.14 : invité, « ? » et « ? RACCOURCIS » ouvrent aussi l’aide (lecture seule)', async () => {
    viewport = mockViewportWidth(1440)
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true }, isAuthenticated: true })
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    act(() => useGraphStore.setState({ documentId: 'forgeron.json' }))
    fireEvent.keyDown(window, { key: '?', code: 'Comma', shiftKey: true })
    expect(screen.getByRole('dialog', { name: 'Raccourcis' })).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('scene-shortcuts-button'))
    expect(screen.queryByRole('dialog', { name: 'Raccourcis' })).toBeNull()
  })

  it('tiroir : Réglages mène à l’écran Réglages', async () => {
    viewport = mockViewportWidth(900)
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    fireEvent.click(screen.getByTestId('scene-header-binder'))
    const drawer = screen.getByRole('dialog', { name: 'Classeur' })
    expect(drawer).toHaveAttribute('aria-keyshortcuts', 'Escape')
    expect(screen.queryAllByRole('complementary', { name: 'Classeur' })).toHaveLength(0)
    fireEvent.click(within(drawer).getByRole('link', { name: /Réglages/ }))
    await waitFor(() => expect(location()).toBe('/reglages?section=modeles'))
    expect(screen.queryByRole('dialog', { name: 'Classeur' })).toBeNull()
  })

  it('tiroir : la palette CTRL+K le ferme', async () => {
    viewport = mockViewportWidth(900)
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    fireEvent.click(screen.getByTestId('scene-header-binder'))
    act(() => useCommandPaletteStore.getState().open())
    expect(screen.queryByRole('dialog', { name: 'Classeur' })).toBeNull()
    expect(screen.getByText('Palette')).toBeInTheDocument()
  })

  it('CTRL+\\ en tiroir : tiroir fermé, de nouveau → rouvert', async () => {
    viewport = mockViewportWidth(900)
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    fireEvent.click(screen.getByTestId('scene-header-binder'))
    pressFocus()
    expect(screen.queryByRole('dialog', { name: 'Classeur' })).toBeNull()
    pressFocus()
    expect(screen.getByRole('dialog', { name: 'Classeur' })).toBeInTheDocument()
  })
})

describe('SceneShell — palette CTRL+K (story 20.25, lot C)', () => {
  beforeEach(() => {
    viewport = mockViewportWidth(1440)
    resetShellStores()
    useGraphStore.setState({ documentId: 'forgeron.json', document: { title: 'Forgeron', nodes: [] } })
  })

  afterEach(() => {
    viewport.restore()
    vi.clearAllMocks()
    window.getSelection()?.removeAllRanges()
  })

  const paletteCommands = () =>
    within(screen.getByRole('list', { name: 'Commandes de la palette' }))
      .getAllByRole('listitem')
      .map((li) => li.textContent)

  it('écrivain : commandes de la scène, de l’écriture et de la navigation, scène ouverte transmise', async () => {
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })

    expect(screen.getByRole('dialog')).toHaveAttribute('data-open-scene', 'forgeron')
    expect(paletteCommands()).toEqual([
      'Vue Script',
      'Vue Graphe',
      'Vue Jouer',
      'Lentille Technique',
      'Mode focus',
      'Nouvelle scène',
      'Réglages',
      'Contexte',
      'Générer en lot',
      'Fiches du GDD',
      "Profils d'auteur",
      'Usage et coûts',
    ])
    // Le raccourci affiché par la palette vient de la table unique.
    const table = GENERAL_SHORTCUTS.flatMap((entry) => entry.keys)
    const shortcuts = screen
      .getAllByRole('listitem')
      .map((li) => li.getAttribute('data-shortcut'))
      .filter(Boolean)
    expect(shortcuts).toEqual(['alt+1', 'alt+2', 'alt+3', 'l', 'ctrl+\\', 'alt+n', 'ctrl+,', 'ctrl+shift+enter'])
    for (const key of shortcuts) expect(table).toContain(key)
  })

  it('invité : ni Réglages, ni Usage et coûts, ni Nouvelle scène, ni Contexte', async () => {
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true } })
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })

    expect(paletteCommands()).toEqual([
      'Vue Script',
      'Vue Graphe',
      'Vue Jouer',
      'Lentille Technique',
      'Mode focus',
      'Fiches du GDD',
      "Profils d'auteur",
    ])
  })

  it('CTRL+K sur un texte sélectionné dans un champ : la palette reste fermée, la sélection intacte', async () => {
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    const field = document.createElement('textarea')
    field.value = 'Une cicatrice qui parle.'
    document.body.appendChild(field)
    field.focus()
    field.setSelectionRange(4, 13)

    fireEvent.keyDown(field, { key: 'k', ctrlKey: true })

    expect(useCommandPaletteStore.getState().isOpen).toBe(false)
    expect(screen.queryByText('Palette')).toBeNull()
    expect([field.selectionStart, field.selectionEnd]).toEqual([4, 13])

    field.setSelectionRange(4, 4)
    fireEvent.keyDown(field, { key: 'k', ctrlKey: true })
    expect(screen.getByText('Palette')).toBeInTheDocument()
    field.remove()
  })

  it('CTRL+K sur une sélection de la page : la palette reste fermée', async () => {
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    const range = document.createRange()
    range.selectNodeContents(screen.getByTestId('scene-breadcrumb-title'))
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })

    expect(screen.queryByText('Palette')).toBeNull()
    expect(window.getSelection()?.toString()).toBe('Forgeron')
  })
})

describe('SceneShell — un seul chemin entre Script et Graphe (story 20.7, lot B)', () => {
  /**
   * START : 01 → A, 02 → D. A : 01 testée (réussite → C, échec → D). D est atteinte par deux
   * chemins : `[02]` (le plus court) et `[01, 01 · ÉCHEC]`. ORPHAN n'est jamais atteinte.
   */
  const reply = (id: string, title: string, choices: unknown[] = []) => ({ id, title, speaker: 'Grish', line: `${title}.`, choices })
  const DOC_NODES = [
    reply('START', 'Ouverture', [{ text: 'Vers A', targetNode: 'A' }, { text: 'Vers D', targetNode: 'D' }]),
    reply('A', 'Atelier', [{ text: 'Tester', test: 'Raison+Artisanat:12', testSuccessNode: 'C', testFailureNode: 'D' }]),
    reply('C', 'Couture'),
    reply('D', 'Départ'),
    reply('ORPHAN', 'Orpheline', [{ text: 'Vers C', targetNode: 'C' }]),
  ]
  const canvasNode = (id: string, type = 'dialogueNode') => ({ id, type, position: { x: 0, y: 0 }, data: { id } })
  const scrolled: Element[] = []
  const originalScrollIntoView = Element.prototype.scrollIntoView

  beforeEach(() => {
    viewport = mockViewportWidth(1440)
    resetShellStores()
    useScriptPathStore.getState().reset()
    window.localStorage.removeItem(`${SCRIPT_PATH_STORAGE_PREFIX}forgeron`)
    useGraphViewStore.getState().clearFocus()
    useGraphStore.setState({
      documentId: 'forgeron.json',
      document: { title: 'Forgeron', nodes: DOC_NODES },
      // La réplique d'un bloc se lit dans la projection du graphe (champ de 18.5b).
      nodes: [
        ...DOC_NODES.map((n) => ({ ...canvasNode(n.id), data: n })),
        canvasNode('test-node-A-choice-0', 'testNode'),
      ],
    })
    scrolled.length = 0
    Element.prototype.scrollIntoView = function scrollIntoView(this: Element) {
      scrolled.push(this)
    }
  })

  afterEach(() => {
    Element.prototype.scrollIntoView = originalScrollIntoView
    viewport.restore()
    window.localStorage.removeItem(`${SCRIPT_PATH_STORAGE_PREFIX}forgeron`)
    vi.clearAllMocks()
  })

  const path = () => useScriptPathStore.getState().paths.forgeron
  const altKey = (digit: 1 | 2) =>
    fireEvent.keyDown(window, { key: digit === 1 ? '&' : 'é', code: `Digit${digit}`, altKey: true })

  it('Jouer → Graphe (ALT+2) : la réplique où la partie attend un choix, pas la fin du chemin prolongé', async () => {
    usePlayStore.getState().reset()
    // Partie arrêtée sur A (START › 01) ; le chemin prolongé par défaut irait jusqu'à C.
    usePlayStore.getState().choose('forgeron', { choiceIndex: 0 }, 'START::0')
    renderShell('/scene?scene=forgeron&vue=jouer')
    await screen.findByTestId('play-view')
    altKey(2)
    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=graphe'))
    expect(useGraphStore.getState().selectedNodeId).toBe('A')
    expect(useGraphViewStore.getState().focusQueue).toEqual(['A'])
    usePlayStore.getState().reset()
  })

  it('Jouer : « Ouvrir dans le script » ouvre le Script sur la réplique en cours et y défile', async () => {
    usePlayStore.getState().reset()
    usePlayStore.getState().choose('forgeron', { choiceIndex: 0 }, 'START::0')
    renderShell('/scene?scene=forgeron&vue=jouer')
    await screen.findByTestId('play-view')
    fireEvent.click(within(screen.getByTestId('scene-view-bar')).getByRole('button', { name: 'Ouvrir dans le script' }))
    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=script'))
    const target = await screen.findByRole('article', { name: 'Réplique Atelier de Grish' })
    await waitFor(() => expect(scrolled).toContain(target))
    expect(path()).toEqual([{ choiceIndex: 0 }])
    usePlayStore.getState().reset()
  })

  it('Jouer → Script (ALT+1) : le Script défile jusqu’à la réplique où la partie attend', async () => {
    usePlayStore.getState().reset()
    usePlayStore.getState().choose('forgeron', { choiceIndex: 0 }, 'START::0')
    renderShell('/scene?scene=forgeron&vue=jouer')
    await screen.findByTestId('play-view')
    altKey(1)
    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=script'))
    const target = await screen.findByRole('article', { name: 'Réplique Atelier de Grish' })
    await waitFor(() => expect(scrolled).toContain(target))
    usePlayStore.getState().reset()
  })

  it('P, « Jouer » ou « Preview scénario » (requestPlayView) ouvrent la vue Jouer depuis le Script', async () => {
    renderShell('/scene?scene=forgeron&vue=script')
    await screen.findByTestId('script-view')
    act(() => useGraphViewStore.getState().requestPlayView())
    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=jouer'))
    expect(await screen.findByTestId('play-view')).toBeInTheDocument()
  })

  it('Script → Graphe (ALT+2) : la dernière réplique du chemin lu est sélectionnée et centrée', async () => {
    useScriptPathStore.getState().setPath('forgeron', [{ choiceIndex: 0 }, { choiceIndex: 0, outcome: 2 }])
    renderShell('/scene?scene=forgeron&vue=script')
    await screen.findByRole('article', { name: 'Réplique Couture de Grish' })
    altKey(2)
    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=graphe'))
    expect(useGraphStore.getState().selectedNodeId).toBe('C')
    expect(useGraphViewStore.getState().focusQueue).toEqual(['C'])
  })

  it('Script → Graphe par la barre de vue : même synchronisation', async () => {
    renderShell('/scene?scene=forgeron&vue=script')
    await screen.findByTestId('script-view')
    fireEvent.click(screen.getByRole('button', { name: 'GRAPHE' }))
    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=graphe'))
    // Sans chemin gardé : 01 partout, donc START › A › issue RÉUSSITE par défaut → C.
    expect(useGraphStore.getState().selectedNodeId).toBe('C')
  })

  it('Graphe → Script (ALT+1) : carte hors du chemin lu → le plus court, Script défile jusqu’à elle', async () => {
    // Chemin lu par défaut : START › A › RÉUSSITE → C. D n'y est pas.
    useGraphStore.getState().setSelectedNode('D')
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    altKey(1)
    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=script'))
    expect(path()).toEqual([{ choiceIndex: 1 }])
    const target = await screen.findByRole('article', { name: 'Réplique Départ de Grish' })
    await waitFor(() => expect(scrolled).toContain(target))
    expect(useScriptPathStore.getState().scrollRequest).toBeNull()
  })

  it('Graphe → Script : carte déjà sur le chemin lu (même plus long) → chemin gardé, Script défile jusqu’à elle', async () => {
    const reading = [{ choiceIndex: 0 }, { choiceIndex: 0, outcome: 1 as const }]
    useScriptPathStore.getState().setPath('forgeron', reading)
    useGraphStore.getState().setSelectedNode('D')
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    altKey(1)
    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=script'))
    expect(path()).toEqual(reading)
    const target = await screen.findByRole('article', { name: 'Réplique Départ de Grish' })
    await waitFor(() => expect(scrolled).toContain(target))
    expect(useScriptPathStore.getState().scrollRequest).toBeNull()
  })

  it('aller-retour Script → Graphe → Script sans changer de sélection : le chemin lu reste', async () => {
    const reading = [{ choiceIndex: 0 }, { choiceIndex: 0, outcome: 1 as const }]
    useScriptPathStore.getState().setPath('forgeron', reading)
    renderShell('/scene?scene=forgeron&vue=script')
    await screen.findByRole('article', { name: 'Réplique Départ de Grish' })
    altKey(2)
    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=graphe'))
    expect(useGraphStore.getState().selectedNodeId).toBe('D')
    altKey(1)
    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=script'))
    expect(path()).toEqual(reading)
  })

  it('Graphe → Script par la palette : une barre de test sélectionnée vaut sa réplique', async () => {
    useGraphStore.getState().setSelectedNode('test-node-A-choice-0')
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    const option = within(screen.getByRole('list', { name: 'Commandes de la palette' }))
      .getAllByRole('listitem')
      .find((li) => li.textContent === 'Vue Script')
    fireEvent.click(option as HTMLElement)
    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=script'))
    // A est sur le chemin lu par défaut : rien n'est écrit, le Script défile seulement.
    expect(path()).toBeUndefined()
    const target = await screen.findByRole('article', { name: 'Réplique Atelier de Grish' })
    await waitFor(() => expect(scrolled).toContain(target))
  })

  it('Graphe → Script : carte jamais atteinte ou aucune sélection → chemin et défilement inchangés', async () => {
    const kept = [{ choiceIndex: 0 }, { choiceIndex: 0, outcome: 2 as const }]
    useScriptPathStore.getState().setPath('forgeron', kept)
    useGraphStore.getState().setSelectedNode('ORPHAN')
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    altKey(1)
    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=script'))
    await screen.findByRole('article', { name: 'Réplique Couture de Grish' })
    expect(path()).toEqual(kept)
    expect(scrolled).toEqual([])
    expect(useScriptPathStore.getState().scrollRequest).toBeNull()

    altKey(2)
    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=graphe'))
    act(() => useGraphStore.getState().clearSelection())
    altKey(1)
    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=script'))
    expect(path()).toEqual(kept)
    expect(scrolled).toEqual([])
  })

  it('barre d’état : aide de gestes en vue Graphe (écrivain), absente après ALT+1', async () => {
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    expect(await screen.findByTestId('scene-gesture-hint')).toBeInTheDocument()
    altKey(1)
    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=script'))
    expect(screen.queryByTestId('scene-gesture-hint')).toBeNull()
  })

  it('« Aller à » (CTRL+CLIC) garde sa cible et ne touche pas au chemin', async () => {
    const kept = [{ choiceIndex: 0 }, { choiceIndex: 0, outcome: 2 as const }]
    useScriptPathStore.getState().setPath('forgeron', kept)
    renderShell('/scene?scene=forgeron&vue=script')
    const atelier = await screen.findByRole('article', { name: 'Réplique Atelier de Grish' })
    fireEvent.click(within(atelier).getByText('Atelier.'), { ctrlKey: true })
    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=graphe'))
    expect(useGraphStore.getState().selectedNodeId).toBe('A')
    expect(useGraphViewStore.getState().focusQueue).toEqual(['A'])
    expect(path()).toEqual(kept)
  })
})

describe('SceneShell — reprise de l’Accueil (story 20.26, lot A)', () => {
  const NODES = [
    {
      id: 'START',
      title: 'Ouverture',
      speaker: 'Grish',
      line: 'Bonjour.',
      choices: [{ text: 'Tenter', test: 'Raison+Artisanat:12', testSuccessNode: 'END' }],
    },
  ]

  beforeEach(() => {
    viewport = mockViewportWidth(1440)
    resetShellStores()
    useScriptPathStore.getState().reset()
    usePlayStore.getState().reset()
    window.localStorage.removeItem(SCENE_RESUME_STORAGE_KEY)
    useGraphStore.setState({ documentId: 'forgeron.json', document: { title: 'Forgeron', nodes: NODES } })
    // Ligne REPRENDRE et lignes de la vue Liste (board `Bibliotheque`) ; Couvertures : `SceneHome.test.tsx`.
    useSceneHomeStore.setState({ view: 'liste' })
  })

  afterEach(() => {
    viewport.restore()
    window.localStorage.removeItem(SCENE_RESUME_STORAGE_KEY)
    vi.clearAllMocks()
  })

  it('scène laissée en vue Jouer : l’Accueil la nomme, ↵ la rouvre en vue Jouer', async () => {
    renderShell('/scene?scene=forgeron&vue=jouer')
    await screen.findByTestId('play-view')
    await waitFor(() =>
      expect(readSceneResume()).toMatchObject({
        sceneId: 'forgeron',
        view: 'jouer',
        position: 'réponse 01 · Réussite, suite à écrire',
      }),
    )

    fireEvent.click(screen.getByRole('link', { name: 'TOUTES LES SCÈNES' }))
    await waitFor(() => expect(location()).toBe('/scene?vue=graphe'))
    const resume = await screen.findByTestId('scene-home-resume')
    expect(resume).toHaveTextContent('Rencontre avec le forgeron itinérant — réponse 01 · Réussite, suite à écrire')
    expect(resume).toHaveTextContent(/LAISSÉE À \d\d:\d\d/)

    ;(document.activeElement as HTMLElement | null)?.blur()
    fireEvent.keyDown(document.body, { key: 'Enter' })
    await waitFor(() => expect(location()).toBe('/scene?scene=forgeron&vue=jouer'))
  })

  it('le changement de vue est gardé ; rien n’est écrit sans scène chargée', async () => {
    useGraphStore.getState().resetGraph()
    renderShell('/scene?scene=forgeron&vue=script')
    await screen.findByTestId('graph-editor-stub')
    expect(readSceneResume()).toBeNull()

    act(() => {
      useGraphStore.setState({ documentId: 'forgeron.json', document: { title: 'Forgeron', nodes: NODES } })
    })
    await waitFor(() => expect(readSceneResume()?.view).toBe('script'))
    fireEvent.keyDown(window, { key: 'é', code: 'Digit2', altKey: true })
    await waitFor(() => expect(readSceneResume()?.view).toBe('graphe'))
  })

  describe('heure de départ', () => {
    const OPENED = new Date(2026, 11, 11, 11, 0)
    const LEFT = new Date(2026, 11, 11, 11, 24)

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(OPENED)
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    it('quitter la scène pour l’Accueil récrit la reprise à l’heure du départ', async () => {
      renderShell('/scene?scene=forgeron&vue=script')
      await waitFor(() => expect(readSceneResume()?.at).toBe(OPENED.toISOString()))

      vi.setSystemTime(LEFT)
      fireEvent.click(screen.getByRole('link', { name: 'TOUTES LES SCÈNES' }))
      await screen.findByTestId('scene-home')
      expect(readSceneResume()).toMatchObject({ sceneId: 'forgeron', view: 'script', at: LEFT.toISOString() })
    })

    it('`pagehide` récrit la reprise à l’heure du départ', async () => {
      renderShell('/scene?scene=forgeron&vue=script')
      await waitFor(() => expect(readSceneResume()?.at).toBe(OPENED.toISOString()))

      vi.setSystemTime(LEFT)
      fireEvent(window, new Event('pagehide'))
      expect(readSceneResume()).toMatchObject({ sceneId: 'forgeron', view: 'script', at: LEFT.toISOString() })
    })
  })

  it('téléphone 375 : l’Accueil passe les lignes en colonne (distribution sous le texte)', async () => {
    viewport.restore()
    viewport = mockViewportWidth(375)
    renderShell('/scene')
    const [row] = await screen.findAllByTestId('scene-home-item')
    expect(row).toHaveStyle({ display: 'flex', flexDirection: 'column' })
  })
})

describe('SceneShell — fonctions de la liste dans l’Accueil (story 20.26, lot C)', () => {
  beforeEach(() => {
    resetSceneHomeStore()
    viewport = mockViewportWidth(1440)
    resetShellStores()
  })

  afterEach(() => {
    viewport.restore()
    vi.clearAllMocks()
  })

  it('auteur : cases ; invité : aucune case, l’Accueil reste lisible', async () => {
    const { unmount } = renderShell('/scene')
    const home = await screen.findByTestId('scene-home')
    expect(await within(home).findAllByTestId('scene-home-item-checkbox')).toHaveLength(3)
    unmount()

    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true } })
    renderShell('/scene')
    const guestHome = await screen.findByTestId('scene-home')
    expect(await within(guestHome).findAllByTestId('scene-home-item')).toHaveLength(3)
    expect(within(guestHome).queryAllByTestId('scene-home-item-checkbox')).toHaveLength(0)
  })

  it('suppression par le menu d’une scène : le classeur et l’Accueil relisent le listing', async () => {
    const deletable = SCENES.map((s) => ({
      ...s,
      capabilities: { can_read: true, can_edit: true, can_delete: true, is_owner: true },
    }))
    vi.mocked(unityDialoguesAPI.listUnityDialogues).mockResolvedValue({ dialogues: deletable, total: 3 })
    vi.mocked(unityDialoguesAPI.deleteUnityDialogue).mockResolvedValue(undefined as never)
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)
    renderShell('/scene')
    const home = await screen.findByTestId('scene-home')
    await within(home).findAllByTestId('scene-home-row')
    const calls = vi.mocked(unityDialoguesAPI.listUnityDialogues).mock.calls.length
    vi.mocked(unityDialoguesAPI.listUnityDialogues).mockResolvedValue({
      dialogues: deletable.filter((s) => s.filename !== 'korga.json'),
      total: 2,
    })
    fireEvent.contextMenu(within(home).getAllByTestId('scene-home-row')[2])
    fireEvent.click(screen.getByTestId('dialogue-list-context-delete'))
    await waitFor(() => expect(within(home).getAllByTestId('scene-home-item')).toHaveLength(2))
    expect(vi.mocked(unityDialoguesAPI.listUnityDialogues).mock.calls.length).toBeGreaterThan(calls)
    expect(screen.getAllByTestId('scene-binder-item')).toHaveLength(2)
    confirmSpy.mockRestore()
  })

  it('rapport de validation : « ouvrir » mène à la scène en vue Graphe, nœud fautif en attente', async () => {
    const setPendingValidationFocusSpy = vi.spyOn(pendingValidationFocus, 'setPendingValidationFocus')
    vi.mocked(batchValidationAPI.batchValidateSync).mockResolvedValue({
      items: [
        {
          document_id: 'korga',
          status: 'invalid',
          issues: [{ type: 'x', message: 'Lien cassé', severity: 'error', source: 'graph', node_id: 'node-7' }],
          validated_at: '',
        },
      ],
      cancelled: false,
      started_at: '',
      finished_at: '',
      valid_count: 0,
      invalid_count: 1,
      skipped_count: 0,
    })
    renderShell('/scene')
    const home = await screen.findByTestId('scene-home')
    fireEvent.click(
      await within(home).findByRole('checkbox', { name: "Sélectionner « Rencontre initiale avec Korga l'Effritée »" }),
    )
    fireEvent.click(within(home).getByRole('button', { name: 'Valider' }))
    fireEvent.click(await screen.findByRole('button', { name: /korga — invalid/ }))
    await waitFor(() => expect(location()).toBe('/scene?scene=korga&vue=graphe'))
    expect(setPendingValidationFocusSpy).toHaveBeenCalledWith('node-7')
  })
})

describe('SceneShell — tiroir Lot, CTRL+MAJ+↵ (story 20.12 lot B)', () => {
  beforeEach(() => {
    viewport = mockViewportWidth(1440)
    resetShellStores()
    useGraphStore.setState({ documentId: 'forgeron.json', document: { title: 'Forgeron', nodes: [] } })
  })

  afterEach(() => {
    viewport.restore()
    vi.clearAllMocks()
  })

  it('écrivain : CTRL+MAJ+↵ ouvre puis ferme le tiroir, ÉCHAP le ferme', async () => {
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true, shiftKey: true })
    expect(await screen.findByTestId('scene-lot-drawer')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true, shiftKey: true })
    await waitFor(() => expect(screen.queryByTestId('scene-lot-drawer')).not.toBeInTheDocument())
    fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true, shiftKey: true })
    fireEvent.keyDown(await screen.findByTestId('scene-lot-drawer'), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByTestId('scene-lot-drawer')).not.toBeInTheDocument())
  })

  it('invité : aucun tiroir', async () => {
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true } })
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true, shiftKey: true })
    expect(screen.queryByTestId('scene-lot-drawer')).not.toBeInTheDocument()
  })

  it('téléphone : aucun tiroir', async () => {
    viewport.restore()
    viewport = mockViewportWidth(390)
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true, shiftKey: true })
    expect(screen.queryByTestId('scene-lot-drawer')).not.toBeInTheDocument()
  })
})

describe('SceneShell — revue en série (story 20.12 lot C)', () => {
  const doneLot = {
    job_id: 'lot-1',
    dialogue_id: 'forgeron.json',
    status: 'completed' as const,
    current: 1,
    total: 1,
    detail: '',
    cancelled: false,
    created_at: '',
    slots: [{ key: 'START|0|-', parent_node_id: 'START', choice_index: 0, outcome: null, outcome_rank: null, level: 0 }],
    results: { 'START|0|-': { key: 'START|0|-', status: 'ok' as const, response: { node: { id: 'lot-a' }, suggested_connections: [], parent_node_id: 'START' } } },
    prompt_tokens: 0,
    completion_tokens: 0,
    estimated_cost_eur: 0,
    spent_cost_eur: 0,
  }

  beforeEach(() => {
    viewport = mockViewportWidth(1440)
    resetShellStores()
    useGraphStore.setState({
      documentId: 'forgeron.json',
      document: { title: 'Forgeron', nodes: [] },
      nodes: [
        { id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { title: 'Ouverture', choices: [{ text: 'Oui.', targetNode: 'lot-a' }] } },
        { id: 'lot-a', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { status: 'pending', line: 'Réplique.' } },
      ] as never,
    })
  })

  afterEach(() => {
    viewport.restore()
    useSceneLotStore.getState().reset()
    vi.clearAllMocks()
  })

  async function openReviewIn(entry: string) {
    renderShell(entry)
    await screen.findByTestId('graph-editor-stub')
    act(() => {
      useSceneLotStore.setState({ dialogueId: 'forgeron.json', job: doneLot })
      useSceneLotStore.getState().openReview()
    })
  }

  it('posée sur la vue, graphe toujours monté ; ÉCHAP revient au Script', async () => {
    await openReviewIn('/scene?scene=forgeron&vue=graphe')
    expect(await screen.findByTestId('scene-lot-review')).toBeInTheDocument()
    expect(screen.getByTestId('scene-graph-pane')).toHaveStyle({ display: 'none' })
    expect(graphEditorProps.last?.sceneView).toBe('script')
    expect(location()).toContain('vue=graphe')
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByTestId('scene-lot-review')).not.toBeInTheDocument())
    expect(location()).toContain('vue=script')
  })

  it('CTRL+MAJ+↵ en revue : le tiroir s’ouvre, la revue se ferme', async () => {
    await openReviewIn('/scene?scene=forgeron&vue=script')
    expect(await screen.findByTestId('scene-lot-review')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true, shiftKey: true })
    expect(await screen.findByTestId('scene-lot-drawer')).toBeInTheDocument()
    expect(screen.queryByTestId('scene-lot-review')).not.toBeInTheDocument()
  })

  it('story 20.16 : en Focus, ÉCHAP ferme d’abord la revue et garde le Focus ; CTRL+\\ y est sans effet', async () => {
    act(() => useSceneFocusStore.setState({ active: true, block: null }))
    await openReviewIn('/scene?scene=forgeron&vue=script')
    expect(await screen.findByTestId('scene-lot-review')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: '\\', code: 'Backslash', ctrlKey: true })
    expect(useSceneFocusStore.getState().active).toBe(true)
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByTestId('scene-lot-review')).not.toBeInTheDocument())
    expect(useSceneFocusStore.getState().active).toBe(true)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(useSceneFocusStore.getState().active).toBe(false)
  })

  it('ALT+2 en revue : la revue se ferme sur la vue demandée', async () => {
    await openReviewIn('/scene?scene=forgeron&vue=script')
    expect(await screen.findByTestId('scene-lot-review')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: '2', code: 'Digit2', altKey: true })
    await waitFor(() => expect(screen.queryByTestId('scene-lot-review')).not.toBeInTheDocument())
  })

  it('« aller à » vers le graphe en revue : la revue se ferme, la vue Graphe reste', async () => {
    await openReviewIn('/scene?scene=forgeron&vue=script')
    expect(await screen.findByTestId('scene-lot-review')).toBeInTheDocument()
    act(() => useGraphViewStore.getState().requestRevealGraph())
    await waitFor(() => expect(location()).toContain('vue=graphe'))
    expect(screen.queryByTestId('scene-lot-review')).not.toBeInTheDocument()
    expect(useSceneLotStore.getState().reviewOpen).toBe(false)
    expect(screen.getByTestId('scene-graph-pane')).toHaveStyle({ display: 'flex' })
  })

  it('invité : pas de revue', async () => {
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true } })
    await openReviewIn('/scene?scene=forgeron&vue=script')
    expect(screen.queryByTestId('scene-lot-review')).not.toBeInTheDocument()
  })

  it('téléphone : pas de revue', async () => {
    viewport.restore()
    viewport = mockViewportWidth(390)
    await openReviewIn('/scene?scene=forgeron&vue=script')
    expect(screen.queryByTestId('scene-lot-review')).not.toBeInTheDocument()
  })
})

describe('SceneShell — Discussion (story 20.21)', () => {
  beforeEach(() => {
    viewport = mockViewportWidth(1440)
    resetShellStores()
    useDiscussionStore.getState().reset()
    useSceneLotStore.getState().closeDrawer()
    vi.mocked(llmUsageAPI.getDialogueCosts).mockResolvedValue({
      dialogue_id: 'forgeron',
      total_cost_eur: 0.01,
      node_count: 1,
      avg_cost_per_node_eur: 0.01,
      breakdown: [
        { node_id: 'START', timestamp: '', model_name: 'gpt-6.2-sol', prompt_tokens: 1, completion_tokens: 1, cost_eur: 0.01, success: true, deleted: false },
      ],
    })
    useGraphStore.setState({
      documentId: 'forgeron.json',
      document: {
        title: 'Forgeron',
        nodes: [
          { id: 'START', title: 'Ouverture', speaker: 'Grish', line: 'Bonjour.', choices: [{ text: 'Salut.', targetNode: 'node-b' }] },
          { id: 'node-b', title: 'Suite', speaker: 'Grish', line: 'Écrit à la main.', choices: [] },
        ],
      },
    })
  })

  afterEach(() => {
    viewport.restore()
    vi.clearAllMocks()
  })

  const paletteOption = (prefix: string) =>
    within(screen.getByRole('list', { name: 'Commandes de la palette' }))
      .queryAllByRole('listitem')
      .find((li) => li.textContent?.startsWith(prefix))

  it('lit l’historique d’usage une fois par scène ; palette « Pourquoi cette réplique ? » sur la réplique sélectionnée', async () => {
    renderShell('/scene?scene=forgeron&vue=script')
    await screen.findByTestId('script-view')
    await waitFor(() => expect(useDiscussionStore.getState().generated?.has('START')).toBe(true))
    expect(llmUsageAPI.getDialogueCosts).toHaveBeenCalledWith('forgeron')
    expect(aiConversationsAPI.listAIConversations).toHaveBeenCalledWith('forgeron')

    act(() => useGraphStore.setState({ selectedNodeId: 'START' }))
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    const option = paletteOption('Pourquoi cette réplique ?')
    expect(option).toHaveTextContent('Pourquoi cette réplique ? — Ouverture, réplique sélectionnée')
    fireEvent.click(option as HTMLElement)
    expect(useDiscussionStore.getState().nodeId).toBe('START')
    expect(await screen.findByTestId('scene-discussion-drawer')).toBeInTheDocument()
  })

  it('palette : absente quand la réplique visée n’a pas de génération', async () => {
    renderShell('/scene?scene=forgeron&vue=script')
    await screen.findByTestId('script-view')
    await waitFor(() => expect(useDiscussionStore.getState().generated).not.toBeNull())
    act(() => useGraphStore.setState({ selectedNodeId: 'node-b' }))
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(paletteOption('Pourquoi cette réplique ?')).toBeUndefined()
  })

  it('un seul tiroir : Lot ferme Discussion, Discussion ferme Lot', async () => {
    renderShell('/scene?scene=forgeron&vue=script')
    await screen.findByTestId('script-view')
    await waitFor(() => expect(useDiscussionStore.getState().generated).not.toBeNull())
    act(() => void useDiscussionStore.getState().open('START', 'writer'))
    expect(await screen.findByTestId('scene-discussion-drawer')).toBeInTheDocument()
    act(() => useSceneLotStore.getState().openDrawer())
    await waitFor(() => expect(useDiscussionStore.getState().nodeId).toBeNull())
    expect(screen.queryByTestId('scene-discussion-drawer')).toBeNull()
    act(() => void useDiscussionStore.getState().open('START', 'writer'))
    await waitFor(() => expect(useSceneLotStore.getState().drawerOpen).toBe(false))
  })

  it('Discussion puis CTRL+MAJ+↵ : le Lot remplace la Discussion et la scène reste inerte derrière lui', async () => {
    renderShell('/scene?scene=forgeron&vue=script')
    await screen.findByTestId('script-view')
    await waitFor(() => expect(useDiscussionStore.getState().generated).not.toBeNull())
    act(() => void useDiscussionStore.getState().open('START', 'writer'))
    expect(await screen.findByTestId('scene-discussion-drawer')).toBeInTheDocument()
    expect(document.querySelector('[inert]')).not.toBeNull()
    fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true, shiftKey: true })
    expect(await screen.findByTestId('scene-lot-drawer')).toBeInTheDocument()
    expect(screen.queryByTestId('scene-discussion-drawer')).toBeNull()
    // Le tiroir qui part retirait l'`inert` posé pour le nouveau quand la fermeture venait d'un effet.
    expect(document.querySelector('[inert]')).not.toBeNull()
  })

  it('téléphone : ni tiroir ni « Pourquoi ? »', async () => {
    viewport.restore()
    viewport = mockViewportWidth(390)
    renderShell('/scene?scene=forgeron&vue=script')
    await screen.findByTestId('script-view')
    expect(useDiscussionStore.getState().drawerAllowed).toBe(false)
    expect(screen.queryByTestId('why-button')).toBeNull()
    expect(llmUsageAPI.getDialogueCosts).not.toHaveBeenCalled()
  })
})

describe('SceneShell — Versions (story 20.17)', () => {
  beforeEach(() => {
    viewport = mockViewportWidth(1440)
    resetShellStores()
    useDiscussionStore.getState().reset()
    useSceneLotStore.getState().closeDrawer()
    useVersionsDrawerStore.getState().close()
    useEditJournalStore.getState().reset()
    useGraphStore.setState({
      documentId: 'forgeron.json',
      document: { title: 'Forgeron', nodes: [{ id: 'START', title: 'Ouverture', speaker: 'Grish', line: 'Bonjour.', choices: [] }] },
    })
    useEditJournalStore.setState({
      dialogueId: 'forgeron.json',
      status: 'ready',
      canWrite: true,
      entries: { START: { versions: [{ id: 'v1', at: '2026-12-18T10:00:00Z', by: 'auteur', kind: 'retouchee', text: 'Bonjour.' }] } },
    })
  })

  afterEach(() => {
    viewport.restore()
    useVersionsDrawerStore.getState().close()
    useEditJournalStore.getState().reset()
    vi.clearAllMocks()
  })

  it('un seul tiroir : Versions ferme le Lot et Demander, eux la ferment ; la scène reste inerte', async () => {
    renderShell('/scene?scene=forgeron&vue=script')
    await screen.findByTestId('script-view')
    expect(useVersionsDrawerStore.getState().drawerAllowed).toBe(true)
    act(() => useSceneLotStore.getState().openDrawer())
    expect(await screen.findByTestId('scene-lot-drawer')).toBeInTheDocument()

    act(() => useVersionsDrawerStore.getState().open('START'))
    expect(await screen.findByTestId('scene-versions-drawer')).toBeInTheDocument()
    expect(screen.queryByTestId('scene-lot-drawer')).toBeNull()
    expect(document.querySelector('[inert]')).not.toBeNull()

    act(() => openAsk({ mode: 'gdd', text: 'Qui forge ?', screen: 'scene.script' }, 'writer'))
    expect(await screen.findByTestId('scene-ask-drawer')).toBeInTheDocument()
    expect(useVersionsDrawerStore.getState().nodeId).toBeNull()
    expect(screen.queryByTestId('scene-versions-drawer')).toBeNull()

    act(() => useVersionsDrawerStore.getState().open('START'))
    expect(await screen.findByTestId('scene-versions-drawer')).toBeInTheDocument()
    expect(useAskStore.getState().isOpen).toBe(false)
    act(() => useSceneLotStore.getState().openDrawer())
    await waitFor(() => expect(useVersionsDrawerStore.getState().nodeId).toBeNull())
    expect(screen.queryByTestId('scene-versions-drawer')).toBeNull()
  })

  it('versions de la scène (10.5) : même tiroir, jamais avec celui d’une réplique ni un autre ; ÉCHAP ferme', async () => {
    renderShell('/scene?scene=forgeron&vue=script')
    await screen.findByTestId('script-view')
    act(() => useVersionsDrawerStore.getState().open('START'))
    act(() => useVersionsDrawerStore.getState().openScene())
    expect(await screen.findByTestId('scene-history-drawer')).toBeInTheDocument()
    expect(screen.queryByTestId('scene-versions-drawer')).toBeNull()
    act(() => useVersionsDrawerStore.getState().open('START'))
    expect(await screen.findByTestId('scene-versions-drawer')).toBeInTheDocument()
    expect(screen.queryByTestId('scene-history-drawer')).toBeNull()
    act(() => useVersionsDrawerStore.getState().openScene())
    act(() => useSceneLotStore.getState().openDrawer())
    await waitFor(() => expect(useVersionsDrawerStore.getState().scene).toBe(false))
    expect(screen.queryByTestId('scene-history-drawer')).toBeNull()

    act(() => useVersionsDrawerStore.getState().openScene())
    await screen.findByTestId('scene-history-drawer')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByTestId('scene-history-drawer')).toBeNull()
  })

  it('pastille « VERSIONS · n » sur le bloc ; palette « Versions de la réplique »', async () => {
    renderShell('/scene?scene=forgeron&vue=script')
    await screen.findByTestId('script-view')
    act(() =>
      useGraphStore.setState({
        nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { id: 'START', speaker: 'Grish', title: 'Ouverture', line: 'Bonjour.', choices: [] } }],
      }),
    )
    expect(await screen.findByTestId('versions-button')).toHaveTextContent('VERSIONS · 1')
    act(() => useGraphStore.setState({ selectedNodeId: 'START' }))
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    const option = within(screen.getByRole('list', { name: 'Commandes de la palette' }))
      .queryAllByRole('listitem')
      .find((li) => li.textContent?.startsWith('Versions de la réplique'))
    expect(option).toBeDefined()
    fireEvent.click(option as HTMLElement)
    expect(useVersionsDrawerStore.getState().nodeId).toBe('START')
  })

  it('téléphone : ni tiroir ni pastille', async () => {
    viewport.restore()
    viewport = mockViewportWidth(390)
    renderShell('/scene?scene=forgeron&vue=script')
    await screen.findByTestId('script-view')
    expect(useVersionsDrawerStore.getState().drawerAllowed).toBe(false)
    expect(screen.queryByTestId('versions-button')).toBeNull()
  })
})

describe('SceneShell — Demander (story 20.22)', () => {
  beforeEach(() => {
    viewport = mockViewportWidth(1440)
    resetShellStores()
    useDiscussionStore.getState().reset()
    useSceneLotStore.getState().closeDrawer()
    useAskStore.getState().close()
    useGraphStore.setState({
      documentId: 'forgeron.json',
      document: { title: 'Forgeron', nodes: [{ id: 'START', title: 'Ouverture', speaker: 'Grish', line: 'Bonjour.', choices: [] }] },
    })
  })

  afterEach(() => {
    viewport.restore()
    useAskStore.getState().close()
    vi.clearAllMocks()
  })

  it('la palette reçoit l’écran ouvert : vue de la scène, Accueil sans scène', async () => {
    const scene = renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(screen.getByRole('dialog')).toHaveAttribute('data-ask-screen', 'scene.graphe')
    act(() => useCommandPaletteStore.getState().close())
    scene.unmount()

    renderShell('/scene')
    await screen.findByTestId('scene-home')
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(screen.getByRole('dialog')).toHaveAttribute('data-ask-screen', 'accueil')
  })

  it('un seul tiroir : Demander ferme le Lot, le Lot ferme Demander ; la scène reste inerte', async () => {
    renderShell('/scene?scene=forgeron&vue=script')
    await screen.findByTestId('script-view')
    expect(useAskStore.getState().drawerAllowed).toBe(true)
    act(() => useSceneLotStore.getState().openDrawer())
    expect(await screen.findByTestId('scene-lot-drawer')).toBeInTheDocument()

    act(() => openAsk({ mode: 'gdd', text: 'Qui forge ?', screen: 'scene.script' }, 'writer'))
    expect(await screen.findByTestId('scene-ask-drawer')).toBeInTheDocument()
    expect(screen.queryByTestId('scene-lot-drawer')).toBeNull()
    expect(document.querySelector('[inert]')).not.toBeNull()
    expect(aiConversationsAPI.previewAIConversation).toHaveBeenCalledWith({ kind: 'gdd_query', question: 'Qui forge ?' }, 'Qui forge ?')

    act(() => useSceneLotStore.getState().openDrawer())
    await waitFor(() => expect(useAskStore.getState().isOpen).toBe(false))
    expect(screen.queryByTestId('scene-ask-drawer')).toBeNull()
  })

  it('téléphone : aucun tiroir Demander', async () => {
    viewport.restore()
    viewport = mockViewportWidth(390)
    renderShell('/scene?scene=forgeron&vue=script')
    await screen.findByTestId('script-view')
    expect(useAskStore.getState().drawerAllowed).toBe(false)
  })
})

describe('SceneShell — lavis de la zone de lecture (story 20.20 lot A)', () => {
  beforeEach(() => {
    window.localStorage.removeItem(SCENE_BINDER_COLLAPSED_STORAGE_KEY)
    resetShellStores()
    viewport = mockViewportWidth(1440)
  })

  afterEach(() => {
    useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE } })
    viewport.restore()
    vi.clearAllMocks()
  })

  const withPlace = () =>
    useGraphStore.setState({
      documentId: 'forgeron.json',
      document: { title: 'Forgeron', nodes: [] },
      scene: { npcs: [], pc: null, place: { name: 'Caravane-atelier', entryId: null, tint: 'braise' }, brief: '', linkedEntries: [] } as never,
    })

  it('Pleine, lieu teinté : halo de la teinte sur <main>', async () => {
    useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE, ambiance: 'pleine' }, systemDark: true })
    withPlace()
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    const main = screen.getByTestId('scene-main')
    expect(main).toHaveAttribute('data-ambiance-tint', 'braise')
    expect(main.style.background).toContain('radial-gradient(90% 70% at 20% 0%')
    expect(main.style.background).toContain('var(--dg-ambiance-braise-wash)')
  })

  it('Aucune : ni halo ni teinte (board `Main`)', async () => {
    useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE, ambiance: 'aucune' }, systemDark: true })
    withPlace()
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    const main = screen.getByTestId('scene-main')
    expect(main).not.toHaveAttribute('data-ambiance-tint')
    expect(main.style.background).toBe('')
  })
})

describe('SceneShell : Comparer deux répliques (story 12.2)', () => {
  beforeEach(() => {
    viewport = mockViewportWidth(1440)
    resetShellStores()
    useScriptPathStore.getState().reset()
    useGraphStore.setState({
      documentId: 'forgeron.json',
      document: {
        title: 'Forgeron',
        nodes: [
          {
            id: 'START',
            title: 'Ouverture',
            speaker: 'Grish',
            line: 'Bonjour.',
            choices: [
              { text: 'Salut.', targetNode: 'node-b' },
              { text: 'Adieu.', targetNode: 'node-c' },
            ],
          },
          { id: 'node-b', title: 'Suite', speaker: 'Grish', line: 'Bien.', choices: [] },
          { id: 'node-c', title: 'Départ', speaker: 'Grish', line: 'Partez.', choices: [] },
          { id: 'node-x', title: 'Perdue', speaker: 'Grish', line: 'Jamais lue.', choices: [] },
        ],
      },
    })
  })
  afterEach(() => {
    act(() => useReplyComparisonStore.getState().close())
    viewport.restore()
    vi.clearAllMocks()
  })

  const paletteCompare = () =>
    within(screen.getByRole('list', { name: 'Commandes de la palette' }))
      .queryAllByRole('listitem')
      .find((li) => li.textContent?.startsWith('Comparer avec…'))
  const goTo = async (title: string) =>
    fireEvent.click(await screen.findByRole('button', { name: `Aller à « ${title} »` }))

  it.each(['writer', 'guest'])('palette (%s) : réplique sélectionnée, sinon dernière lue', async (role) => {
    useAuthStore.setState({ user: { id: 'u', username: 'u', role, is_active: true } as never })
    renderShell('/scene?scene=forgeron&vue=script')
    await screen.findByTestId('script-view')
    act(() => useGraphStore.setState({ selectedNodeId: null }))
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(paletteCompare()).toHaveTextContent('Comparer avec… — Suite')
    act(() => useGraphStore.setState({ selectedNodeId: 'node-c' }))
    expect(paletteCompare()).toHaveTextContent('Comparer avec… — Départ')
    fireEvent.click(paletteCompare()!)
    expect(await screen.findByRole('dialog', { name: 'Comparer avec une autre réplique' })).toBeInTheDocument()
    expect(useReplyComparisonStore.getState().firstId).toBe('node-c')
  })

  it('« aller à » depuis le Script : le chemin mène à la réplique', async () => {
    renderShell('/scene?scene=forgeron&vue=script')
    await screen.findByTestId('script-view')
    act(() => useReplyComparisonStore.getState().openPair('START', 'node-c'))
    await goTo('Départ')
    expect(await screen.findByRole('article', { name: /Réplique Départ/ })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Comparer deux répliques' })).toBeNull()
    expect(screen.getByTestId('location')).toHaveTextContent('vue=script')
  })

  it('« aller à » depuis le Graphe : la carte, sans changer de vue', async () => {
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    const jumpToNode = vi.fn()
    const real = useGraphStore.getState().jumpToNode
    useGraphStore.setState({ jumpToNode })
    act(() => useReplyComparisonStore.getState().openPair('START', 'node-c'))
    await goTo('Départ')
    expect(jumpToNode).toHaveBeenCalledWith('node-c')
    expect(screen.getByTestId('location')).toHaveTextContent('vue=graphe')
    useGraphStore.setState({ jumpToNode: real })
  })

  it('« aller à » une réplique jamais atteinte depuis le Script : le Graphe la montre', async () => {
    renderShell('/scene?scene=forgeron&vue=script')
    await screen.findByTestId('script-view')
    act(() => useReplyComparisonStore.getState().openPair('START', 'node-x'))
    await goTo('Perdue')
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('vue=graphe'))
  })

  it('sous 768 px : fermée, et ne se rouvre pas', async () => {
    renderShell('/scene?scene=forgeron&vue=script')
    await screen.findByTestId('script-view')
    act(() => useReplyComparisonStore.getState().openPair('START', 'node-c'))
    await screen.findByRole('dialog', { name: 'Comparer deux répliques' })
    act(() => viewport.setWidth(390))
    expect(screen.queryByRole('dialog', { name: 'Comparer deux répliques' })).toBeNull()
    act(() => useReplyComparisonStore.getState().openPicker('START'))
    expect(useReplyComparisonStore.getState().firstId).toBeNull()
  })
})

describe('Bandeaux au-dessus des trois vues (story 11.2)', () => {
  beforeEach(() => {
    viewport = mockViewportWidth(1440)
    vi.mocked(unityDialoguesAPI.listUnityDialogues).mockResolvedValue({ dialogues: SCENES, total: 3 })
    useAuthStore.setState({ user: { id: 'w', username: 'marc', role: 'writer', is_active: true }, isAuthenticated: true })
    useGraphStore.getState().resetGraph()
  })
  afterEach(() => {
    useGraphStore.setState({ journalRecovery: null })
    viewport.restore()
  })

  it.each(['script', 'graphe', 'jouer'])('vue %s : « Télécharger » et « Reprendre / Écarter » visibles, une fois chacun', async (view) => {
    renderShell(`/scene?scene=forgeron&vue=${view}`)
    await screen.findByTestId('graph-editor-stub')
    act(() =>
      useGraphStore.setState({
        documentId: 'forgeron',
        journalRecovery: {
          documentId: 'forgeron',
          serverRevision: 3,
          conflict: false,
          entry: {
            documentId: 'forgeron',
            seq: 4,
            baseRevision: 3,
            savedAt: Date.now(),
            document: { schemaVersion: '1.2.0', nodes: [] },
            scene: null,
            layout: {},
            flagBindings: [],
            dirty: { scene: false, title: false, flags: false },
          },
        },
      }),
    )
    expect(screen.getAllByTestId('journal-recovery-banner')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Reprendre' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Écarter' })).toBeVisible()
    expect(screen.getAllByTestId('export-download-banner')).toHaveLength(1)
    expect(screen.getByTestId('export-download-banner')).toBeVisible()
  })
})

describe('Aide depuis la scène (story 11.2)', () => {
  beforeEach(() => {
    viewport = mockViewportWidth(1440)
    vi.mocked(unityDialoguesAPI.listUnityDialogues).mockResolvedValue({ dialogues: SCENES, total: 3 })
    useAuthStore.setState({ user: { id: 'w', username: 'marc', role: 'writer', is_active: true }, isAuthenticated: true })
    useGraphStore.getState().resetGraph()
  })
  const from = () => (JSON.parse(screen.getByTestId('location-state').textContent!) as { from: unknown }).from

  afterEach(() => viewport.restore())

  it.each(['writer', 'guest'])('%s : lien du classeur, scène et vue retenues', async (role) => {
    useAuthStore.setState({ user: { id: 'u', username: 'u', role, is_active: true } as never })
    renderShell('/scene?scene=forgeron&vue=graphe')
    await screen.findByTestId('graph-editor-stub')
    fireEvent.click(await screen.findByTestId('scene-binder-help'))
    expect(location()).toBe('/aide')
    expect(from()).toMatchObject({ path: '/scene?scene=forgeron&vue=graphe', label: 'Retour à la scène' })
  })

  it('classeur replié : « ? » du rail ; sans scène, retour à toutes les scènes', async () => {
    act(() => viewport.setWidth(1100))
    renderShell('/scene')
    fireEvent.click(await screen.findByTestId('scene-binder-rail-help'))
    expect(location()).toBe('/aide')
    expect(from()).toEqual({ path: '/scene?vue=graphe', label: 'Toutes les scènes' })
  })

  it('mode Focus : liste des raccourcis, puis « Aide »', async () => {
    renderShell('/scene?scene=forgeron&vue=script')
    await screen.findByTestId('graph-editor-stub')
    act(() => {
      useGraphStore.setState({ documentId: 'forgeron.json' })
      useSceneFocusStore.setState({ active: true, block: null })
    })
    expect(screen.queryByTestId('scene-binder-help')).toBeNull()
    fireEvent.click(screen.getByTestId('scene-shortcuts-button'))
    fireEvent.click(await screen.findByTestId('shortcuts-help-link'))
    expect(location()).toBe('/aide')
  })
})
