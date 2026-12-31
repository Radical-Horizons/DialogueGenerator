/**
 * Palette CTRL+K (story 20.25, lot C ; board `Palette`) : matrice de la spec.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SAMPLE_LISTING } from '../../../testFixtures/sampleListing'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Node } from 'reactflow'
import * as unityDialoguesAPI from '../../../api/unityDialogues'
import * as gddFichesAPI from '../../../api/gddFiches'
import { useAuthStore } from '../../../store/authStore'
import { useCommandPaletteStore, type PaletteCommand } from '../../../store/commandPaletteStore'
import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { useScriptPathStore } from '../../../store/scriptPathStore'
import type { UnityDialogueListResponse, UnityDialogueMetadata } from '../../../types/api'
import type { GddFichesSearchResponse } from '../../../types/gddFiches'
import { GENERAL_SHORTCUTS } from '../../../utils/generalShortcuts'
import { GRAPH_SHORTCUT_KEYS } from '../../../utils/graphShortcutKeys'
import { SCENE_PALETTE_GUEST_PLACEHOLDER, ScenePalette } from './ScenePalette'
import { GRAPH_JUMP_PALETTE_ID, paletteShortcutLabel } from './paletteCommands'

vi.mock('../../../api/unityDialogues', () => ({ listUnityDialogues: vi.fn() }))
vi.mock('../../../api/gddFiches', () => ({ searchGddFiches: vi.fn() }))

const scene = (filename: string, title: string, reply_count: number, modified_time: string): UnityDialogueMetadata => ({
  filename,
  file_path: '',
  size_bytes: 0,
  modified_time,
  title,
  reply_count,
})

const SCENES = [
  scene('forgeron.json', 'Rencontre avec le forgeron itinérant', 19, '2026-12-02T09:00:00'),
  scene('plis.json', "Rencontre dans les plis d'ossements", 11, '2026-11-01T09:00:00'),
  scene('cicatrices.json', 'Les Cicatrices du col', 4, '2026-10-01T09:00:00'),
]

const dialogueNode = (id: string, line: string, title = '', responses: string[] = []): Node => ({
  id,
  type: 'dialogueNode',
  position: { x: 0, y: 0 },
  data: { id, line, title, speaker: 'Grish', choices: responses.map((text) => ({ text })) },
})

const NODES: Node[] = [
  dialogueNode('START', "Ah. Une présence qui marche sur le monde sans y laisser d'empreinte.", 'Ouverture'),
  dialogueNode(
    'node-9db0',
    "Vous ne m'offrez pas votre mémoire, mais vous m'offrez votre confiance. Vous aviez le choix de laisser la cicatrice exister — je l'aurais honorée.",
    'Échec critique',
  ),
  dialogueNode('node-3836', 'Vous la confiez à quelqu’un qui respecte la trame des CICATRICES.', 'Réussite'),
  { id: 'test-node-START-choice-0', type: 'testNode', position: { x: 0, y: 0 }, data: { line: 'cicatrice' } },
]

const FICHES: GddFichesSearchResponse = {
  query: 'cicat',
  total: 89,
  results: [
    { id: 'f1', category: 'communautes', category_label: 'Communautés', name: 'Symbiotisme', excerpt: '…dont les cicatrices servaient de preuve', hits: 25, in_name: false },
    { id: 'f2', category: 'personnages', category_label: 'Personnages', name: 'Nahastra la Saigneuse', excerpt: '…le temps de leur cicatrisation', hits: 14, in_name: false },
    { id: 'f3', category: 'lieux', category_label: 'Lieux', name: 'Mont Cicatrice', excerpt: 'Le Pic balafré', hits: 7, in_name: true },
  ],
}

const run = {
  viewGraph: vi.fn(),
  focus: vi.fn(),
  newNode: vi.fn(),
  jump: vi.fn(),
}

const COMMANDS: PaletteCommand[] = [
  { id: 'scene.view-graph', label: 'Vue Graphe', shortcut: 'alt+2', run: () => run.viewGraph() },
  { id: 'scene.focus', label: 'Mode focus', shortcut: 'ctrl+\\', run: () => run.focus() },
]

function LocationProbe() {
  const location = useLocation()
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>
}

function renderPalette(openSceneId: string | null = 'forgeron', trailingCommands?: PaletteCommand[], view = 'graphe') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/scene?scene=forgeron&vue=${view}`]}>
        <button type="button">avant</button>
        <ScenePalette openSceneId={openSceneId} commands={openSceneId ? COMMANDS : []} trailingCommands={trailingCommands} />
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

function openWithFocusOn(label: string) {
  screen.getByRole('button', { name: label }).focus()
  act(() => useCommandPaletteStore.getState().open())
}

const input = () => screen.getByTestId('scene-palette-input') as HTMLInputElement
const type = (value: string) => fireEvent.change(input(), { target: { value } })
const groupLabels = () => screen.queryAllByRole('group').map((g) => g.getAttribute('aria-label'))
const group = (name: string) => screen.getByRole('group', { name })
const selectedOption = () => screen.getAllByRole('option').find((o) => o.getAttribute('aria-selected') === 'true')

describe('ScenePalette (story 20.25, lot C)', () => {
  beforeEach(() => {
    useAuthStore.setState({ user: { id: 'w', username: 'marc', role: 'writer', is_active: true }, isAuthenticated: true })
    vi.mocked(unityDialoguesAPI.listUnityDialogues).mockResolvedValue({ dialogues: SCENES, total: 3, sample: SAMPLE_LISTING })
    vi.mocked(gddFichesAPI.searchGddFiches).mockResolvedValue(FICHES)
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({ nodes: NODES })
    useCommandPaletteStore.setState({ isOpen: false, commandSources: {} })
    useCommandPaletteStore.getState().publishCommands('graph-actions', [
      { id: 'graph.new-node', label: 'Nouvelle réplique', run: () => run.newNode() },
      { id: GRAPH_JUMP_PALETTE_ID, label: 'Aller à une réplique', shortcut: GRAPH_SHORTCUT_KEYS.jumpToNode, run: () => run.jump() },
    ])
  })

  afterEach(() => {
    vi.clearAllMocks()
    act(() => useCommandPaletteStore.getState().close())
  })

  it('board : placeholder, ÉCHAP, pied, commandes seules à vide avec leur raccourci', async () => {
    renderPalette()
    openWithFocusOn('avant')

    expect(input()).toHaveAttribute('placeholder', 'Chercher une scène, une réplique, une fiche, ou taper > pour une commande')
    expect(input()).toHaveFocus()
    expect(groupLabels()).toEqual(['COMMANDES'])
    const commands = within(group('COMMANDES'))
    expect(commands.getByText('TAPER > POUR LES SEULES COMMANDES')).toBeInTheDocument()
    expect(commands.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Aller à une réplique' + 'CTRL+J' + '↵',
      'Vue Graphe' + 'ALT+2',
      'Mode focus' + 'CTRL+\\',
      'Nouvelle réplique',
      "Ouvrir l'aide" + 'Guides et recherche',
    ])
    expect(screen.getByTestId('scene-palette-total')).toHaveTextContent('0 RÉSULTATS · 5 COMMANDES')
    expect(screen.getByText(/NAVIGUER/)).toHaveTextContent('↑↓ NAVIGUER · ↵ OUVRIR · ÉCHAP FERMER')
    expect(gddFichesAPI.searchGddFiches).not.toHaveBeenCalled()
  })

  it('« cicat » dans la scène ouverte : SCÈNES, RÉPLIQUES avec extraits, 3 FICHES, COMMANDES', async () => {
    renderPalette()
    openWithFocusOn('avant')
    type('cicat')

    await waitFor(() => expect(groupLabels()).toEqual(['SCÈNES', 'RÉPLIQUES DE CETTE SCÈNE', 'FICHES DU GDD', 'COMMANDES']))
    const scenes = within(group('SCÈNES'))
    expect(scenes.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Rencontre avec le forgeron itinérantOUVERTE · 19 RÉPLIQUES↵',
      'Les Cicatrices du col4 RÉPLIQUES',
    ])
    expect(scenes.getByText('Cicat').tagName).toBe('MARK')

    const lines = within(group('RÉPLIQUES DE CETTE SCÈNE'))
    expect(lines.getByText('2')).toBeInTheDocument()
    const [first, second] = lines.getAllByRole('option')
    expect(first).toHaveTextContent(/^…aviez le choix de laisser la cicatrice exister/)
    expect(first).toHaveTextContent(/Échec critique9DB0$/)
    expect(within(first).getByText('cicat').tagName).toBe('MARK')
    expect(second).toHaveTextContent(/Réussite3836$/)
    expect(within(second).getByText('CICAT').tagName).toBe('MARK')

    const fiches = within(group('FICHES DU GDD'))
    expect(fiches.getByText('89 FICHES · 3 PREMIÈRES')).toBeInTheDocument()
    expect(fiches.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Symbiotisme…dont les cicatrices servaient de preuveCOMMUNAUTÉS · 25',
      'Nahastra la Saigneuse…le temps de leur cicatrisationPERSONNAGES · 14',
      'Mont CicatriceLe Pic balafréLIEUX',
    ])
    expect(gddFichesAPI.searchGddFiches).toHaveBeenCalledTimes(1)
    expect(vi.mocked(gddFichesAPI.searchGddFiches).mock.calls[0].slice(0, 2)).toEqual(['cicat', 3])
    expect(screen.getByTestId('scene-palette-total')).toHaveTextContent('7 RÉSULTATS · 5 COMMANDES')
  })

  it('une réplique se trouve aussi par une de ses réponses et par son titre, une rangée chacune', () => {
    useGraphStore.setState({
      nodes: [
        dialogueNode('START', 'Montrez-moi la pièce.', 'Ouverture', ['Devinez.', 'Voici la lame.', 'La lame ?']),
        dialogueNode('node-b', 'Belle pièce.', 'La lame'),
        dialogueNode('node-c', 'Non.'),
      ],
    })
    renderPalette()
    openWithFocusOn('avant')
    type('lame')

    const rows = within(group('RÉPLIQUES DE CETTE SCÈNE')).getAllByRole('option')
    expect(rows.map((o) => o.textContent)).toEqual([
      'Voici la lame.Ouverture · réponse 02START↵',
      'Belle pièce.La lameDE-B',
    ])
    expect(rows.map((o) => o.querySelector('mark')?.textContent)).toEqual(['lame', 'lame'])
    // Le locuteur n'est pas cherché : il est sur toutes ses répliques.
    type('grish')
    expect(groupLabels()).not.toContain('RÉPLIQUES DE CETTE SCÈNE')
  })

  describe('en vue Script', () => {
    const lineOf = (id: string, line: string, targetNode?: string) => ({
      id,
      line,
      title: id,
      speaker: 'Grish',
      choices: targetNode ? [{ choiceId: `c-${id}`, text: 'Suite', targetNode }] : [],
    })
    beforeEach(async () => {
      await import('./ScriptJumpWindow')
      useGraphStore.setState({
        documentId: 'forgeron',
        document: { nodes: [lineOf('START', 'Entrez.', 'lue'), lineOf('lue', 'Sur le chemin.'), lineOf('hors', 'Hors du chemin.')] },
        nodes: [dialogueNode('START', 'Entrez.', 'Ouverture'), dialogueNode('lue', 'Sur le chemin.', 'Lue'), dialogueNode('hors', 'Hors du chemin.', 'Hors')],
      } as never)
      useScriptPathStore.setState({ scrollRequest: null })
    })
    const reveals = () => useGraphViewStore.getState().revealGraphRequests

    it('une réplique du chemin lu : le Script y défile et reste ; une autre ouvre le Graphe', () => {
      renderPalette('forgeron', undefined, 'script')
      const before = reveals()
      openWithFocusOn('avant')
      type('sur le chemin')
      fireEvent.click(screen.getByText('Sur le chemin'))
      expect(useScriptPathStore.getState().scrollRequest?.nodeId).toBe('lue')
      expect(reveals()).toBe(before)

      openWithFocusOn('avant')
      type('hors du')
      fireEvent.click(screen.getByText('Hors du'))
      expect(reveals()).toBe(before + 1)
      expect(useGraphStore.getState().selectedNodeId).toBe('hors')
    })

    it.each(['CTRL+J', 'la commande « Aller à une réplique »'])('%s ouvre la fenêtre sans quitter le Script', async (how) => {
      renderPalette('forgeron', undefined, 'script')
      const before = reveals()
      if (how === 'CTRL+J') fireEvent.keyDown(window, { key: 'j', ctrlKey: true })
      else {
        openWithFocusOn('avant')
        fireEvent.click(screen.getByText('Aller à une réplique'))
      }
      expect(run.jump).not.toHaveBeenCalled()
      fireEvent.change(await screen.findByLabelText('Titre ou identifiant de la réplique'), { target: { value: 'lue' } })
      fireEvent.click(await screen.findByRole('option', { name: /lue/i }))
      expect(useScriptPathStore.getState().scrollRequest?.nodeId).toBe('lue')
      expect(reveals()).toBe(before)
      expect(screen.queryByLabelText('Titre ou identifiant de la réplique')).toBeNull()
    })
  })

  it('recherche GDD en échec : pas de groupe FICHES, le reste marche', async () => {
    vi.mocked(gddFichesAPI.searchGddFiches).mockRejectedValue(new Error('500'))
    renderPalette()
    openWithFocusOn('avant')
    type('cicat')

    await waitFor(() => expect(gddFichesAPI.searchGddFiches).toHaveBeenCalled())
    await waitFor(() => expect(groupLabels()).toEqual(['SCÈNES', 'RÉPLIQUES DE CETTE SCÈNE', 'COMMANDES']))
    expect(screen.queryByTestId('scene-palette-empty')).toBeNull()
  })

  it('seule la dernière réponse GDD s’affiche', async () => {
    let resolveFirst: (value: GddFichesSearchResponse) => void = () => {}
    vi.mocked(gddFichesAPI.searchGddFiches)
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve }))
      .mockResolvedValueOnce({ query: 'balaf', total: 1, results: [FICHES.results[2]] })
    renderPalette()
    openWithFocusOn('avant')
    type('cicat')
    await waitFor(() => expect(gddFichesAPI.searchGddFiches).toHaveBeenCalledTimes(1))
    type('balaf')
    await waitFor(() => expect(gddFichesAPI.searchGddFiches).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(within(group('FICHES DU GDD')).getByText('1')).toBeInTheDocument())

    await act(async () => resolveFirst(FICHES))

    expect(within(group('FICHES DU GDD')).getAllByRole('option')).toHaveLength(1)
    expect(screen.queryByText('Symbiotisme')).toBeNull()
  })

  it('« >vue » : seules les commandes, filtrées et comptées', async () => {
    renderPalette()
    openWithFocusOn('avant')
    type('>vue')

    expect(groupLabels()).toEqual(['COMMANDES'])
    expect(within(group('COMMANDES')).getByText('1')).toBeInTheDocument()
    expect(within(group('COMMANDES')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Vue GrapheALT+2↵'])
    await new Promise((resolve) => setTimeout(resolve, 260))
    expect(gddFichesAPI.searchGddFiches).not.toHaveBeenCalled()
  })

  it('aucune correspondance : message du board, commandes visibles', async () => {
    vi.mocked(gddFichesAPI.searchGddFiches).mockResolvedValue({ query: 'zzzq', total: 0, results: [] })
    renderPalette()
    openWithFocusOn('avant')
    type('zzzq')

    expect(await screen.findByTestId('scene-palette-empty')).toHaveTextContent(
      'Aucune scène, réplique ni fiche ne contient « zzzq ». Les commandes restent disponibles avec >.',
    )
    expect(groupLabels()).toEqual(['COMMANDES'])
  })

  it('clavier : ↓↑ parcourent les rangées, ↵ sur une réplique la sélectionne et ferme, le focus revient', async () => {
    renderPalette()
    openWithFocusOn('avant')
    type('cicat')
    await waitFor(() => expect(groupLabels()).toContain('FICHES DU GDD'))
    const dialog = screen.getByRole('dialog')

    expect(selectedOption()).toHaveTextContent('Rencontre avec le forgeron')
    fireEvent.keyDown(dialog, { key: 'ArrowDown' })
    fireEvent.keyDown(dialog, { key: 'ArrowDown' })
    fireEvent.keyDown(dialog, { key: 'ArrowUp' })
    fireEvent.keyDown(dialog, { key: 'ArrowDown' })
    expect(selectedOption()).toHaveTextContent('9DB0')
    expect(input()).toHaveAttribute('aria-activedescendant', selectedOption()?.id)
    fireEvent.keyDown(dialog, { key: 'Tab' })
    expect(input()).toHaveFocus()

    fireEvent.keyDown(dialog, { key: 'Enter' })

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(useGraphStore.getState().selectedNodeId).toBe('node-9db0')
    expect(screen.getByRole('button', { name: 'avant' })).toHaveFocus()
  })

  it('ÉCHAP ferme et rend le focus à l’élément d’avant', () => {
    renderPalette()
    openWithFocusOn('avant')

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })

    expect(useCommandPaletteStore.getState().isOpen).toBe(false)
    expect(screen.getByRole('button', { name: 'avant' })).toHaveFocus()
  })

  it('↵ sur une scène l’ouvre ; clic sur une fiche ouvre l’écran Fiches', async () => {
    renderPalette()
    openWithFocusOn('avant')
    type('plis')
    await waitFor(() => expect(groupLabels()).toContain('SCÈNES'))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' })
    expect(screen.getByTestId('location')).toHaveTextContent('/scene?scene=plis&vue=graphe')

    act(() => useCommandPaletteStore.getState().open())
    type('cicat')
    await waitFor(() => expect(groupLabels()).toContain('FICHES DU GDD'))
    fireEvent.click(screen.getByText('Nahastra la Saigneuse'))
    expect(screen.getByTestId('location')).toHaveTextContent('/fiches?cat=personnages&fiche=f2')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('une commande s’exécute et ferme la palette', () => {
    renderPalette()
    openWithFocusOn('avant')
    fireEvent.click(screen.getByText('Mode focus'))

    expect(run.focus).toHaveBeenCalledTimes(1)
    expect(useCommandPaletteStore.getState().isOpen).toBe(false)
  })

  it('écran Fiches (pas de scène) : pas de RÉPLIQUES, et la scène n’est pas « OUVERTE »', async () => {
    useCommandPaletteStore.setState({ commandSources: {} })
    renderPalette(null)
    openWithFocusOn('avant')
    type('cicat')

    await waitFor(() => expect(groupLabels()).toEqual(['SCÈNES', 'FICHES DU GDD', 'COMMANDES']))
    expect(within(group('SCÈNES')).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Les Cicatrices du col4 RÉPLIQUES↵',
    ])
  })

  it('les commandes publiées disparaissent quand leur source se retire', () => {
    renderPalette()
    openWithFocusOn('avant')
    expect(screen.getByText('Nouvelle réplique')).toBeInTheDocument()

    act(() => useCommandPaletteStore.getState().withdrawCommands('graph-actions'))

    expect(screen.queryByText('Nouvelle réplique')).toBeNull()
    expect(screen.queryByText('Aller à une réplique')).toBeNull()
  })

  it('rangées arrivées après ↓ : la sélection reste sur sa rangée, ↵ ouvre celle-là', async () => {
    let resolveScenes: (value: UnityDialogueListResponse) => void = () => {}
    vi.mocked(unityDialoguesAPI.listUnityDialogues).mockImplementation(
      () => new Promise((resolve) => { resolveScenes = resolve }),
    )
    vi.mocked(gddFichesAPI.searchGddFiches).mockResolvedValue({ query: 'cicat', total: 0, results: [] })
    renderPalette()
    openWithFocusOn('avant')
    type('cicat')
    expect(groupLabels()).toEqual(['RÉPLIQUES DE CETTE SCÈNE', 'COMMANDES'])
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowDown' })
    expect(selectedOption()).toHaveTextContent('3836')

    await act(async () => resolveScenes({ dialogues: SCENES, total: 3, sample: SAMPLE_LISTING }))
    await waitFor(() => expect(groupLabels()).toEqual(['SCÈNES', 'RÉPLIQUES DE CETTE SCÈNE', 'COMMANDES']))

    expect(selectedOption()).toHaveTextContent('3836')
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' })
    expect(useGraphStore.getState().selectedNodeId).toBe('node-3836')
  })

  it('scènes en chargement : pas de message vide, puis la première scène trouvée est sélectionnée', async () => {
    let resolveScenes: (value: UnityDialogueListResponse) => void = () => {}
    vi.mocked(unityDialoguesAPI.listUnityDialogues).mockImplementation(
      () => new Promise((resolve) => { resolveScenes = resolve }),
    )
    vi.mocked(gddFichesAPI.searchGddFiches).mockResolvedValue({ query: 'plis', total: 0, results: [] })
    useCommandPaletteStore.setState({ commandSources: {} })
    renderPalette(null)
    openWithFocusOn('avant')
    type('plis')
    await waitFor(() => expect(gddFichesAPI.searchGddFiches).toHaveBeenCalled())
    await act(async () => {})
    expect(screen.getAllByRole('option').map((o) => o.firstChild?.textContent)).toEqual(["Ouvrir l'aide"])
    expect(screen.queryByTestId('scene-palette-empty')).toBeNull()

    await act(async () => resolveScenes({ dialogues: SCENES, total: 3, sample: SAMPLE_LISTING }))

    await waitFor(() => expect(selectedOption()).toHaveTextContent("Rencontre dans les plis d'ossements"))
    expect(screen.queryByTestId('scene-palette-empty')).toBeNull()
  })

  it('la scène ouverte trouvée par une seule de ses répliques reste « OUVERTE » en tête', async () => {
    vi.mocked(gddFichesAPI.searchGddFiches).mockResolvedValue({ query: 'empreinte', total: 0, results: [] })
    renderPalette()
    openWithFocusOn('avant')
    type('empreinte')

    await waitFor(() => expect(groupLabels()).toEqual(['SCÈNES', 'RÉPLIQUES DE CETTE SCÈNE', 'COMMANDES']))
    expect(within(group('SCÈNES')).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Rencontre avec le forgeron itinérantOUVERTE · 19 RÉPLIQUES↵',
    ])
  })

  it('COMMANDES : aller à, commandes de l’écran, autres publiées, puis celles de queue', () => {
    const trailing = vi.fn()
    renderPalette('forgeron', [{ id: 'screen.usage', label: 'Usage et coûts', run: trailing }])
    openWithFocusOn('avant')

    expect(within(group('COMMANDES')).getAllByRole('option').map((o) => o.firstChild?.textContent)).toEqual([
      'Aller à une réplique',
      'Vue Graphe',
      'Mode focus',
      'Nouvelle réplique',
      'Usage et coûts',
      "Ouvrir l'aide",
    ])
    fireEvent.click(screen.getByText('Usage et coûts'))
    expect(trailing).toHaveBeenCalledTimes(1)
    expect(useCommandPaletteStore.getState().isOpen).toBe(false)
  })

  it('« Ouvrir l’aide » : la page d’aide, avec la scène quittée', () => {
    renderPalette()
    openWithFocusOn('avant')
    fireEvent.click(screen.getByText("Ouvrir l'aide"))
    expect(screen.getByTestId('location')).toHaveTextContent('/aide')
    expect(useCommandPaletteStore.getState().isOpen).toBe(false)
  })

  it('démontée ouverte (retour arrière), elle ferme l’état partagé', () => {
    const { unmount } = renderPalette()
    openWithFocusOn('avant')
    unmount()
    expect(useCommandPaletteStore.getState().isOpen).toBe(false)
  })

  it('clavier logiciel ouvert (story 17.4) : la fenêtre s’arrête au-dessus de lui', () => {
    const originalHeight = window.innerHeight
    try {
      Object.defineProperty(window, 'innerHeight', { value: 640, configurable: true, writable: true })
      Object.defineProperty(window, 'visualViewport', {
        value: Object.assign(new EventTarget(), { offsetTop: 0, height: 340 }),
        configurable: true,
      })
      renderPalette()
      openWithFocusOn('avant')
      expect(screen.getByRole('dialog').style.maxHeight).toBe('calc(100vh - 372px)')
    } finally {
      Reflect.deleteProperty(window, 'visualViewport')
      Object.defineProperty(window, 'innerHeight', { value: originalHeight, configurable: true, writable: true })
    }
  })

  it('rangées de 44 px sous 1024 px, hauteurs du board au-dessus', () => {
    const original = window.matchMedia
    const stubWidth = (wide: boolean) => {
      window.matchMedia = vi.fn((query: string) => ({
        matches: wide && query === '(min-width: 1024px)',
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })) as unknown as typeof window.matchMedia
    }
    try {
      stubWidth(false)
      const narrow = renderPalette()
      openWithFocusOn('avant')
      for (const option of screen.getAllByRole('option')) expect(option.style.height).toBe('44px')
      act(() => useCommandPaletteStore.getState().close())
      narrow.unmount()

      stubWidth(true)
      renderPalette()
      openWithFocusOn('avant')
      for (const option of screen.getAllByRole('option')) expect(option.style.height).toBe('31px')
    } finally {
      window.matchMedia = original
    }
  })

  it('invité : scènes et répliques, sans recherche de fiches ni question au modèle', async () => {
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true } })
    renderPalette()
    openWithFocusOn('avant')
    expect(screen.getByRole('dialog', { name: 'Chercher, aller à' })).toBeInTheDocument()
    expect(input()).toHaveAttribute('placeholder', SCENE_PALETTE_GUEST_PLACEHOLDER)
    type('cicat')
    await waitFor(() => expect(groupLabels()).toContain('SCÈNES'))
    // Passé le délai de frappe, la recherche de fiches serait partie.
    await act(() => new Promise((resolve) => setTimeout(resolve, 400)))
    expect(groupLabels()).toEqual(['SCÈNES', 'RÉPLIQUES DE CETTE SCÈNE', 'COMMANDES'])
    expect(gddFichesAPI.searchGddFiches).not.toHaveBeenCalled()
  })

  it('chaque raccourci de commande figure dans `generalShortcuts.ts`', () => {
    const shortcuts = ['alt+2', 'ctrl+\\', 'alt+n', 'ctrl+,', GRAPH_SHORTCUT_KEYS.jumpToNode]
    const table = GENERAL_SHORTCUTS.flatMap((s) => s.keys)
    for (const key of shortcuts) expect(table).toContain(key)
    expect(paletteShortcutLabel('ctrl+\\')).toBe('CTRL+\\')
    expect(paletteShortcutLabel('ctrl+g')).toBe('CTRL+G')
    expect(paletteShortcutLabel('ctrl+e')).toBe('')
  })
})
