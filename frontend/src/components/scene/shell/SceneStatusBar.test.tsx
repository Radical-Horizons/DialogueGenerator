/**
 * Barre d'état complète (story 20.5, lot B) : matrice d'entrée de la spec.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { Node } from 'reactflow'
import { validateDocumentSchema } from '../../../api/dialogues'
import * as graphAPI from '../../../api/graph'
import { useAuthStore } from '../../../store/authStore'
import { useDrawerStore } from '../../../store/drawerStore'
import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { useLLMStore } from '../../../store/llmStore'
import { usePlayStore } from '../../../store/playStore'
import { useSceneLotStore } from '../../../store/sceneLotStore'
import type { ValidationErrorDetail } from '../../../types/graph'
import { useSceneFicheStatusStore } from '../../../store/sceneFicheStatusStore'
import { useSceneSearchStore } from '../../../store/sceneSearchStore'
import { SCENE_ESTIMATE_DEBOUNCE_MS, countContextFiches } from '../../../hooks/useSceneReplyEstimate'
import { emptySelection } from '../../../utils/sceneSheet'
import { SceneHealthPopover } from './SceneHealthPopover'
import { SceneStatusBar } from './SceneStatusBar'
import { formatTokensPerReply } from './statusBarStyles'
import { flushSceneDiagnostics } from '../../../store/sceneDiagnosticsStore'
import { toTextCardsWorkingLayout } from '../../../utils/syncDocLayout'
import { useAppearanceStore } from '../../../store/appearanceStore'
import { DEFAULT_APPEARANCE } from '../../../utils/appearance'
import { mockViewportWidth, type ViewportMock } from '../../../test/mockViewportWidth'
import { networkFailure } from '../../../testFixtures/apiErrors'

vi.mock('../../../api/graph', () => ({ estimateCost: vi.fn() }))
vi.mock('../../../api/dialogues', () => ({ previewUnityDialogueExport: vi.fn(), validateDocumentSchema: vi.fn() }))
vi.mock('../../../api/config', () => ({ listLLMModels: vi.fn().mockResolvedValue({ models: [] }) }))
vi.mock('../../../api/sceneReview', () => ({
  estimateSceneReview: vi.fn().mockResolvedValue({
    prompt_tokens: 9000,
    completion_tokens: 2500,
    estimated_cost_usd: 0.05,
    estimated_cost_eur: 0.04,
    model_id: 'gpt-6.2-sol',
  }),
  reviewScene: vi.fn(),
}))

const MODELS = [
  {
    api_identifier: 'gpt-6.2-sol',
    display_name: 'GPT-6.2 Sol',
    client_type: 'openai' as const,
  },
  {
    api_identifier: 'gpt-6-luna',
    display_name: 'GPT-6 Luna',
    client_type: 'openai' as const,
  },
]

const dialogueNode = (id: string, line: string, speaker = 'Grish'): Node => ({
  id,
  type: 'dialogueNode',
  position: { x: 0, y: 0 },
  data: { id, speaker, line },
})

const NODES = [dialogueNode('START', 'Ah. Une présence.'), dialogueNode('node-1', 'Bien.')]

const problem = (severity: 'error' | 'warning', node_id: string, message: string): ValidationErrorDetail => ({
  type: severity === 'error' ? 'broken_reference' : 'empty_node',
  severity,
  node_id,
  message,
})

const SHEET = {
  npcs: [{ name: 'Grish', entryId: 'grish' }],
  pc: { name: 'L’Éthérée', entryId: 'etheree' },
  place: null,
  linkedEntries: [],
  brief: '',
  tones: [],
  authorProfileId: null,
}

/** Laisse passer le délai de l'estimation (minuteries simulées). */
function elapseDebounce() {
  act(() => {
    vi.advanceTimersByTime(SCENE_ESTIMATE_DEBOUNCE_MS)
  })
}

function setScene(validationErrors: ValidationErrorDetail[] = []) {
  useGraphStore.setState({
    documentId: 'forgeron.json',
    document: { title: 'Forgeron', nodes: [{ id: 'START', line: 'Ah. Une présence.' }] },
    nodes: NODES,
    edges: [{ id: 'e', source: 'START', target: 'node-1' }],
    validationErrors,
    intentionalCycles: [],
    scene: SHEET as never,
    lastSavedAt: new Date(2026, 11, 3, 11, 24).getTime(),
    hasUnsavedChanges: false,
    isSaving: false,
    lastSaveError: null,
  })
  act(() => flushSceneDiagnostics())
}

function setWriter() {
  useAuthStore.setState({
    user: { id: 'w', username: 'marc', role: 'writer', is_active: true },
    isAuthenticated: true,
  })
}

/** Scène aux diagnostics connus : 3 erreurs, 1 réponse vide, 1 réplique jamais atteinte. */
const PROBLEM_NODES = [
  {
    id: 'START',
    title: 'Ouverture',
    line: 'Ah. Une présence.',
    choices: [
      { choiceId: 'c-perdue', text: 'Partir.', targetNode: 'node-absente' },
      { choiceId: 'c-reliee', text: '', targetNode: 'node-vide' },
      { choiceId: 'c-vide', text: '' },
    ],
  },
  { id: 'node-vide', title: 'Vide', line: '', choices: [] },
  { id: 'node-seule', title: 'Seule', line: 'Personne.', choices: [] },
]

function setDocument(nodes: unknown[]) {
  useGraphStore.setState({
    document: { title: 'Forgeron', nodes } as never,
    layout: toTextCardsWorkingLayout({ nodes: {}, nodesLR: {} }) as never,
  })
  // Les nœuds du graphe suivent le document : « aller à » et Délier les lisent.
  useGraphStore.setState({
    nodes: (nodes as { id: string; line: string }[]).map((n) => ({
      ...dialogueNode(n.id, n.line),
      data: { ...(n as object), id: n.id },
    })),
    edges: [],
  })
  act(() => flushSceneDiagnostics())
}

const footer = () => screen.getByRole('contentinfo', { name: 'État de la scène' })

describe('SceneStatusBar (story 20.5, lot B)', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    useLLMStore.setState({ model: 'gpt-6.2-sol', availableModels: MODELS })
    vi.mocked(graphAPI.estimateCost).mockResolvedValue({
      estimated_cost_usd: 0.01,
      estimated_cost_eur: 0.01,
      prompt_tokens: 12_000,
      completion_tokens: 480,
      model_id: 'gpt-6.2-sol',
      provider: 'openai',
    })
    setWriter()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it('écrivain : segments dans l’ordre du board, seuls PROBLÈMES, MODÈLE et ? RACCOURCIS se cliquent', async () => {
    setScene()
    render(<SceneStatusBar hasScene />, { wrapper: MemoryRouter })
    await waitFor(() => expect(screen.getByTestId('scene-tokens-per-reply')).toBeInTheDocument())

    const text = (footer().textContent ?? '').replace(/\s/g, ' ')
    const order = [
      'ENREGISTRÉ · 11:24',
      'AUCUN PROBLÈME',
      'CONTEXTE · 2 FICHES',
      '≈ 12 500 TOKENS / RÉPLIQUE',
      'GPT-6.2 SOL',
      'MOTS · ≈',
      '? RACCOURCIS',
    ].map((s) => text.indexOf(s))
    expect(order.every((i) => i >= 0)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)

    const buttons = within(footer()).getAllByRole('button')
    expect(buttons.map((b) => b.textContent)).toEqual(['AUCUN PROBLÈME▴', 'GPT-6.2 SOL▴', '? RACCOURCIS'])
  })

  it('erreurs et avertissements du front : « n ERREURS », popover à deux groupes, résumé', () => {
    setScene()
    setDocument(PROBLEM_NODES)
    render(<SceneStatusBar hasScene />, { wrapper: MemoryRouter })
    const button = screen.getByTestId('scene-health-button')
    expect(button).toHaveTextContent('3 ERREURS')
    fireEvent.click(button)
    const dialog = screen.getByRole('dialog', { name: 'Santé de la scène' })
    expect(within(dialog).getByTestId('scene-health-summary')).toHaveTextContent(
      "3 erreurs ; seul « Vérifier l'export Unity » dit si l'export est bloqué. 2 avertissements n'empêchent rien.",
    )
    expect(dialog).toHaveTextContent('ERREURS · 3')
    expect(dialog).toHaveTextContent('AVERTISSEMENTS · 2 — CALCULÉS EN CONTINU')
    const rows = within(dialog).getAllByTestId('scene-health-problem')
    expect(rows.map((r) => r.firstElementChild?.nextElementSibling?.firstElementChild?.textContent)).toEqual([
      'Réponse reliée à une réplique introuvable',
      'Réponse vide reliée à une suite',
      'Réplique vide',
      'Réponses vides',
      'Répliques jamais atteintes',
    ])
    expect(rows[0]).toHaveTextContent('RÉP. 01')
    expect(within(rows[0]).getByRole('button', { name: /^délier/ })).toBeInTheDocument()
    expect(within(rows[0]).queryByRole('button', { name: /^écrire/ })).toBeNull()
    expect(within(rows[1]).getByRole('button', { name: /^écrire/ })).toBeInTheDocument()
    expect(within(rows[1]).getByRole('button', { name: /^délier/ })).toBeInTheDocument()
    expect(rows[3]).toHaveTextContent('RÉP. 03 · 1 DANS LA SCÈNE')
    expect(rows[4]).toHaveTextContent('Aucun chemin depuis l’ouverture')
    expect(rows[4]).toHaveTextContent('1 DANS LA SCÈNE')
    // « Relire la scène » à la demande (lot B) ; aucun groupe RELECTURE avant la première passe.
    expect(within(dialog).getByTestId('scene-health-review-run')).toHaveTextContent('Relire la scène')
    expect(within(dialog).queryByTestId('scene-health-review')).toBeNull()
    expect(dialog).toHaveTextContent('AUTRES VÉRIFICATIONS : Cycles · Flags · Lore · Fiches non utilisées · Note de qualité')
  })

  it('avertissements seuls : « 2 AVERTISSEMENTS »', () => {
    setScene()
    setDocument([
      { id: 'START', line: 'Bonjour.', choices: [{ choiceId: 'a', text: '' }, { choiceId: 'b', text: '' }] },
    ])
    render(<SceneStatusBar hasScene />, { wrapper: MemoryRouter })
    expect(screen.getByTestId('scene-health-button')).toHaveTextContent('2 AVERTISSEMENTS')
  })

  it('la validation serveur du graphe n’entre plus dans la santé de la scène', () => {
    setScene([problem('error', 'START', 'Réplique supprimée'), problem('warning', 'node-1', 'Orphelin')])
    render(<SceneStatusBar hasScene />, { wrapper: MemoryRouter })
    expect(screen.getByTestId('scene-health-button')).toHaveTextContent('AUCUN PROBLÈME')
  })

  it('Délier : la cible introuvable est vidée en une étape d’undo, l’erreur part aussitôt', () => {
    setScene()
    setDocument(PROBLEM_NODES)
    render(<SceneStatusBar hasScene />, { wrapper: MemoryRouter })
    fireEvent.click(screen.getByTestId('scene-health-button'))
    const dialog = screen.getByRole('dialog', { name: 'Santé de la scène' })
    fireEvent.click(within(dialog).getAllByRole('button', { name: /^délier/ })[0])
    expect(screen.getByTestId('scene-health-button')).toHaveTextContent('2 ERREURS')
    expect(useGraphStore.getState().undoStack).toHaveLength(1)
  })

  it('compte sans droit d’écriture : LECTURE SEULE, ni ENREGISTRÉ, ni modèle, ni lot, ni aide de gestes, ni estimation', () => {
    vi.useFakeTimers()
    setScene()
    useGraphStore.setState({ canEditDocument: false })
    render(<SceneStatusBar hasScene view="graphe" />, { wrapper: MemoryRouter })
    const bar = footer()
    expect(within(bar).getByTestId('scene-read-only')).toHaveTextContent('LECTURE SEULE')
    expect(bar).not.toHaveTextContent(/ENREGISTR|SUITES? À ÉCRIRE|GPT/)
    expect(within(bar).queryByTestId('scene-gesture-hint')).toBeNull()
    expect(within(bar).getAllByRole('button').map((b) => b.dataset.testid)).toEqual([
      'scene-health-button',
      'scene-shortcuts-button',
    ])
    elapseDebounce()
    expect(graphAPI.estimateCost).not.toHaveBeenCalled()
    act(() => useGraphStore.setState({ canEditDocument: true }))
    expect(bar).toHaveTextContent('ENREGISTRÉ')
    expect(within(bar).queryByTestId('scene-read-only')).toBeNull()
  })

  it('sans droit d’écriture : ni « écrire » ni « délier », « aller à » reste', () => {
    setScene()
    setDocument(PROBLEM_NODES)
    useGraphStore.setState({ canEditDocument: false })
    render(<SceneStatusBar hasScene />, { wrapper: MemoryRouter })
    fireEvent.click(screen.getByTestId('scene-health-button'))
    const dialog = screen.getByRole('dialog', { name: 'Santé de la scène' })
    expect(within(dialog).queryAllByRole('button', { name: /^(écrire|délier) —/ })).toHaveLength(0)
    expect(within(dialog).getAllByRole('button', { name: /^aller à/ }).length).toBeGreaterThan(0)
  })

  it('« écrire » d’une réponse vide reliée ouvre son champ ; « suivante » parcourt les avertissements', () => {
    setScene()
    setDocument([...PROBLEM_NODES, { id: 'node-ailleurs', title: 'Ailleurs', line: 'Rien.', choices: [] }])
    render(<SceneStatusBar hasScene />, { wrapper: MemoryRouter })
    fireEvent.click(screen.getByTestId('scene-health-button'))
    fireEvent.click(screen.getByRole('button', { name: /^écrire — Réponse vide reliée/ }))
    expect(useGraphViewStore.getState().choiceEditRequest).toEqual({ nodeId: 'START', choiceKey: 'c-reliee' })
    expect(useGraphStore.getState().selectedNodeId).toBe('START')
    fireEvent.click(screen.getByTestId('scene-health-button'))
    fireEvent.click(screen.getByTestId('scene-health-next-unreached'))
    // Montre le cas que la ligne nomme désormais ; le popover reste ouvert pour la suivante.
    expect(useGraphStore.getState().selectedNodeId).toBe('node-ailleurs')
    expect(screen.getByRole('dialog', { name: 'Santé de la scène' })).toBeInTheDocument()
  })

  it('réponse vide sans suite : « écrire » ouvre son champ et « aller à » y mène, popover fermé ; un seul cas, pas de « suivante »', () => {
    setScene()
    setDocument(PROBLEM_NODES)
    render(<SceneStatusBar hasScene />, { wrapper: MemoryRouter })
    fireEvent.click(screen.getByTestId('scene-health-button'))
    expect(screen.queryByTestId('scene-health-next-empty')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^écrire — Réponses vides/ }))
    expect(useGraphViewStore.getState().choiceEditRequest).toEqual({ nodeId: 'START', choiceKey: 'c-vide' })
    expect(screen.queryByRole('dialog', { name: 'Santé de la scène' })).toBeNull()

    fireEvent.click(screen.getByTestId('scene-health-button'))
    const unreached = screen.getAllByTestId('scene-health-problem').at(-1)!
    expect(within(unreached).queryByRole('button', { name: /^écrire/ })).toBeNull()
    fireEvent.click(within(unreached).getByRole('button', { name: /^aller à/ }))
    expect(useGraphStore.getState().selectedNodeId).toBe('node-seule')
    expect(screen.queryByRole('dialog', { name: 'Santé de la scène' })).toBeNull()
  })

  it('téléphone, vue Graphe (en lecture) : une réponse vide sans suite n’offre pas « écrire »', () => {
    const viewport = mockViewportWidth(375)
    try {
      setScene()
      setDocument(PROBLEM_NODES)
      render(<SceneHealthPopover open compact view="graphe" onToggle={vi.fn()} onClose={vi.fn()} />, { wrapper: MemoryRouter })
      const dialog = screen.getByRole('dialog', { name: 'Santé de la scène' })
      expect(within(dialog).queryByRole('button', { name: /^écrire/ })).toBeNull()
      expect(within(dialog).getAllByRole('button', { name: /^aller à/ }).length).toBeGreaterThan(0)
    } finally {
      viewport.restore()
    }
  })

  it('téléphone (20.18 lot A) : « écrire » seulement pour une réplique que le Script atteint', () => {
    setScene()
    setDocument([...PROBLEM_NODES, { id: 'node-orpheline', title: 'Orpheline', line: '', choices: [] }])
    render(<SceneStatusBar hasScene compact view="script" />, { wrapper: MemoryRouter })
    fireEvent.click(screen.getByTestId('scene-health-button'))
    const dialog = screen.getByRole('dialog', { name: 'Santé de la scène' })
    const writes = within(dialog).getAllByRole('button', { name: /^écrire —/ })
    expect(writes.map((b) => b.getAttribute('aria-label'))).toEqual([
      expect.stringMatching(/^écrire — Réponse vide reliée/),
      expect.stringMatching(/^écrire — Réplique vide, .*Vide/),
      expect.stringMatching(/^écrire — Réponses vides/),
    ])
    // La réplique jamais atteinte ne s'écrit qu'au graphe, en lecture au téléphone : « aller à » seul.
    const orphan = within(dialog)
      .getAllByTestId('scene-health-problem')
      .find((row) => row.textContent?.includes('Orpheline'))
    expect(orphan).toBeDefined()
    expect(within(orphan as HTMLElement).queryByRole('button', { name: /^écrire/ })).toBeNull()
    expect(within(orphan as HTMLElement).getByRole('button', { name: /^aller à/ })).toBeInTheDocument()
  })

  it('graphe sain : « AUCUN PROBLÈME », phrase du board', () => {
    setScene()
    render(<SceneStatusBar hasScene />, { wrapper: MemoryRouter })
    fireEvent.click(screen.getByTestId('scene-health-button'))
    expect(screen.getByRole('dialog', { name: 'Santé de la scène' })).toHaveTextContent(
      "Aucun problème. Les erreurs et les avertissements de la scène s'afficheront ici, chacun avec un lien vers sa réplique.",
    )
  })

  it('« aller à » sélectionne et centre le nœud, puis ferme le popover', () => {
    setScene()
    setDocument(PROBLEM_NODES)
    const focusNode = vi.spyOn(useGraphViewStore.getState(), 'focusNode')
    try {
      render(<SceneStatusBar hasScene />, { wrapper: MemoryRouter })
      fireEvent.click(screen.getByTestId('scene-health-button'))
      fireEvent.click(screen.getAllByRole('button', { name: 'aller à « Vide »' })[0])
      expect(useGraphStore.getState().selectedNodeId).toBe('node-vide')
      expect(focusNode).toHaveBeenCalledWith('node-vide')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    } finally {
      focusNode.mockRestore()
    }
  })

  it('Vérifier l’export Unity : verdict du dialogue enregistré, état « VALIDE · hh:mm », erreurs listées, erreur réseau', async () => {
    setScene()
    useGraphStore.setState({ documentId: 'scene_a' })
    const validateSchema = vi.mocked(validateDocumentSchema)
    validateSchema.mockResolvedValueOnce({ is_valid: true, errors: [], error_count: 0 })
    render(<SceneStatusBar hasScene />, { wrapper: MemoryRouter })
    fireEvent.click(screen.getByTestId('scene-health-button'))
    expect(screen.getByTestId('scene-health-export-state')).toHaveTextContent('EXPORT UNITY · NON VÉRIFIÉ')
    fireEvent.click(screen.getByTestId('scene-health-export-check'))
    await waitFor(() =>
      expect(screen.getByTestId('scene-health-export-state')).toHaveTextContent(/^EXPORT UNITY · VALIDE · \d\d:\d\d$/),
    )
    expect(validateSchema).toHaveBeenCalledExactlyOnceWith('scene_a')

    validateSchema.mockResolvedValueOnce({ is_valid: false, errors: ['La scène est vide.'], error_count: 1 })
    fireEvent.click(screen.getByTestId('scene-health-export-check'))
    await waitFor(() => expect(screen.getByTestId('scene-health-export-error-item')).toHaveTextContent('La scène est vide.'))
    expect(within(screen.getByTestId('scene-health-export-error-item')).queryByRole('button')).toBeNull()
    expect(screen.getByTestId('scene-health-export-state')).toHaveTextContent('1 ERREUR ·')

    validateSchema.mockRejectedValueOnce(networkFailure())
    fireEvent.click(screen.getByTestId('scene-health-export-check'))
    await waitFor(() => expect(screen.getByTestId('scene-health-export-failed')).toHaveTextContent(/serveur injoignable/i))
    expect(screen.getByTestId('scene-health-export-state')).toHaveTextContent('EXPORT UNITY · VÉRIFICATION IMPOSSIBLE')

    validateSchema.mockResolvedValueOnce({ is_valid: true, errors: [], error_count: 0 })
    fireEvent.click(within(screen.getByTestId('scene-health-export-failed')).getByRole('button', { name: 'Réessayer' }))
    await waitFor(() => expect(screen.getByTestId('scene-health-export-state')).toHaveTextContent('VALIDE'))
  })

  it.each([['graphe'], ['script'], ['jouer']] as const)(
    'export refusé, vue %s : « aller à » mène à la réplique et ferme le popover',
    async (view) => {
      setScene()
      setDocument([{ id: 'START', title: 'Ouverture', line: 'Bonjour.' }])
      useGraphStore.setState({ documentId: 'scene_a' })
      const message = "Une réponse n'a pas de texte : l'écrire ou la supprimer."
      vi.mocked(validateDocumentSchema).mockResolvedValueOnce({
        is_valid: false,
        errors: [message],
        error_count: 1,
        structured_errors: [{ code: 'x', message, node_id: 'START' }],
      })
      const revealed = () => useGraphViewStore.getState().revealGraphRequests
      const before = revealed()
      render(<SceneStatusBar hasScene view={view} />, { wrapper: MemoryRouter })
      fireEvent.click(screen.getByTestId('scene-health-button'))
      fireEvent.click(screen.getByTestId('scene-health-export-check'))
      fireEvent.click(await screen.findByRole('button', { name: `aller à « Ouverture » — ${message}` }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      // Le Script fait défiler son bloc ; les autres vues ouvrent le graphe sur la carte.
      expect(revealed() - before).toBe(view === 'script' ? 0 : 1)
      if (view !== 'script') expect(useGraphStore.getState().selectedNodeId).toBe('START')
    },
  )

  it('autres vérifications : Lore passe par le graphe, qui s’affiche', () => {
    setScene()
    render(<SceneStatusBar hasScene />, { wrapper: MemoryRouter })
    fireEvent.click(screen.getByTestId('scene-health-button'))
    fireEvent.click(screen.getByTestId('scene-health-check-lore'))
    expect(useGraphViewStore.getState().sceneCheckRequest).toMatchObject({ kind: 'lore' })
    expect(screen.queryByRole('dialog', { name: 'Santé de la scène' })).not.toBeInTheDocument()
  })

  it('ÉCHAP ferme le popover sans propager et rend le focus à son bouton', () => {
    setScene()
    const outer = vi.fn()
    window.addEventListener('keydown', outer)
    render(<SceneStatusBar hasScene />, { wrapper: MemoryRouter })
    const button = screen.getByTestId('scene-health-button')
    fireEvent.click(button)
    const dialog = screen.getByRole('dialog', { name: 'Santé de la scène' })
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(button).toHaveAttribute('aria-controls', dialog.id)
    expect(dialog).toHaveFocus()
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(button).toHaveFocus()
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(outer).not.toHaveBeenCalled()
    window.removeEventListener('keydown', outer)
  })

  it('un seul popover ouvert ; clic dehors et second clic ferment', () => {
    setScene()
    render(
      <>
        <button type="button">dehors</button>
        <SceneStatusBar hasScene />
      </>,
      { wrapper: MemoryRouter },
    )
    const health = screen.getByTestId('scene-health-button')
    const model = screen.getByTestId('scene-model-button')
    fireEvent.click(health)
    fireEvent.pointerDown(model)
    fireEvent.click(model)
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(screen.getByRole('dialog', { name: 'Modèle' })).toBeInTheDocument()

    fireEvent.pointerDown(model)
    fireEvent.click(model)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(model).toHaveFocus()

    fireEvent.click(screen.getByTestId('scene-shortcuts-button'))
    expect(screen.getByRole('dialog', { name: 'Raccourcis' })).toBeInTheDocument()
    fireEvent.pointerDown(screen.getByRole('button', { name: 'dehors' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('clic dans un graphe qui arrête la propagation : ferme, sans ramener le focus à la barre', () => {
    setScene()
    render(
      <>
        <div data-testid="canvas" tabIndex={-1} onPointerDown={(e) => e.stopPropagation()} />
        <SceneStatusBar hasScene />
      </>,
    )
    const canvas = screen.getByTestId('canvas')
    const button = screen.getByTestId('scene-health-button')
    fireEvent.click(button)
    expect(screen.getByRole('dialog', { name: 'Santé de la scène' })).toHaveFocus()
    fireEvent.pointerDown(canvas)
    canvas.focus()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(canvas).toHaveFocus()
    expect(button).not.toHaveFocus()
  })

  it('choisir un modèle ferme et rend le focus au bouton', () => {
    setScene()
    render(<SceneStatusBar hasScene />, { wrapper: MemoryRouter })
    const button = screen.getByTestId('scene-model-button')
    fireEvent.click(button)
    fireEvent.click(screen.getByRole('button', { name: /GPT-6 Luna/ }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(button).toHaveFocus()
  })

  it('changer de modèle : libellé changé, estimation relancée avec ce modèle', async () => {
    setScene()
    render(<SceneStatusBar hasScene />, { wrapper: MemoryRouter })
    await waitFor(() => expect(graphAPI.estimateCost).toHaveBeenCalledTimes(1))
    expect(vi.mocked(graphAPI.estimateCost).mock.calls[0][0]).toMatchObject({
      parent_node_id: 'START',
      llm_model_identifier: 'gpt-6.2-sol',
      npc_speaker_id: 'Grish',
    })

    fireEvent.click(screen.getByTestId('scene-model-button'))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    const option = screen.getByRole('button', { name: /GPT-6 Luna/ })
    expect(option).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: /GPT-6.2 Sol/ })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(option)

    expect(useLLMStore.getState().model).toBe('gpt-6-luna')
    expect(screen.getByTestId('scene-model-button')).toHaveTextContent('GPT-6 LUNA')
    await waitFor(() => expect(graphAPI.estimateCost).toHaveBeenCalledTimes(2))
    expect(vi.mocked(graphAPI.estimateCost).mock.calls[1][0].llm_model_identifier).toBe('gpt-6-luna')
  })

  it('changer la fiche (brief, PNJ) relance l’estimation', () => {
    vi.useFakeTimers()
    setScene()
    render(<SceneStatusBar hasScene />, { wrapper: MemoryRouter })
    elapseDebounce()
    expect(graphAPI.estimateCost).toHaveBeenCalledTimes(1)

    act(() => {
      useGraphStore.setState({ scene: { ...SHEET, brief: 'Le forgeron cache une dette.' } as never })
    })
    elapseDebounce()
    expect(graphAPI.estimateCost).toHaveBeenCalledTimes(2)
    expect(vi.mocked(graphAPI.estimateCost).mock.calls[1][0].user_instructions).toContain(
      'Le forgeron cache une dette.',
    )

    act(() => {
      useGraphStore.setState({
        scene: { ...SHEET, npcs: [{ name: 'Valkazer', entryId: 'valkazer' }] } as never,
      })
    })
    elapseDebounce()
    expect(graphAPI.estimateCost).toHaveBeenCalledTimes(3)
    expect(vi.mocked(graphAPI.estimateCost).mock.calls[2][0].npc_speaker_id).toBe('Valkazer')
  })

  describe('recherche dans le GDD à refaire (story 15.6)', () => {
    const chosen = (id: string) => ({
      id, mode: 'excerpt', section_filters: null, justification: { reason: 'deduction' }, sections: [], sections_chosen: false,
    })
    const searched = (brief: string) => ({
      ...SHEET,
      brief,
      gddSearch: {
        elements: { species: { Moribandons: chosen('mori') } },
        searchedAt: 't1',
        costEur: 0.01,
        start: { npcs: SHEET.npcs, pc: SHEET.pc, place: null, tones: [], brief: 'Avant.' },
      },
    })
    const setSearched = (brief: string) => act(() => useGraphStore.setState({ scene: searched(brief) as never }))
    beforeEach(() => {
      setWriter()
      setScene()
    })
    const context = () => screen.getByTestId('scene-context-count')
    const bar = () => render(<SceneStatusBar hasScene contextDrawerAllowed />, { wrapper: MemoryRouter })
    afterEach(() => {
      useSceneFicheStatusStore.setState({ statuses: {} })
      useSceneSearchStore.setState({ runs: {} })
    })

    it('marque et causes dans CONTEXTE ; rien une fois la valeur remise, ni pendant la relance', () => {
      setSearched('Après.')
      bar()
      expect(context()).toHaveTextContent('CONTEXTE · 3 FICHES▲ À REFAIRE')
      expect(screen.getByTitle('Recherche à refaire : brief')).toBeInTheDocument()
      act(() => useSceneSearchStore.setState({ runs: { 'forgeron.json': { searchId: 's', startedAt: 0 } } }))
      expect(context()).toHaveTextContent(/^CONTEXTE · 3 FICHES$/)
      act(() => useSceneSearchStore.setState({ runs: {} }))
      setSearched('Avant.')
      expect(context()).toHaveTextContent(/^CONTEXTE · 3 FICHES$/)
    })

    it('fiche introuvable : hors du compte, dite dans les causes', () => {
      setSearched('Avant.')
      useSceneFicheStatusStore.setState({
        statuses: { 'forgeron.json': { missing: new Set(['mori']), sectionsGone: new Set(), searchedAt: 't1' } },
      })
      bar()
      expect(context()).toHaveTextContent('CONTEXTE · 2 FICHES▲ À REFAIRE')
      expect(screen.getByTitle('Recherche à refaire : fiche introuvable')).toBeInTheDocument()
    })

    it('lecteur : aucune marque', () => {
      setSearched('Après.')
      act(() => useGraphStore.setState({ canEditDocument: false }))
      render(<SceneStatusBar hasScene />, { wrapper: MemoryRouter })
      expect(context()).toHaveTextContent(/^CONTEXTE · 3 FICHES$/)
      act(() => useGraphStore.setState({ canEditDocument: true }))
    })
  })

  it('ni frappe ni glisser ne relancent l’estimation', () => {
    vi.useFakeTimers()
    setScene()
    render(<SceneStatusBar hasScene />, { wrapper: MemoryRouter })
    elapseDebounce()
    expect(graphAPI.estimateCost).toHaveBeenCalledTimes(1)
    act(() => {
      useGraphStore.setState({
        nodes: [
          { ...NODES[0], position: { x: 40, y: 80 }, data: { ...NODES[0].data, line: 'Ah. Une présence qui marche.' } },
          NODES[1],
        ],
      })
    })
    elapseDebounce()
    expect(graphAPI.estimateCost).toHaveBeenCalledTimes(1)
  })

  it('estimation en erreur : pas de segment TOKENS', async () => {
    vi.mocked(graphAPI.estimateCost).mockRejectedValue(new Error('500'))
    setScene()
    render(<SceneStatusBar hasScene />, { wrapper: MemoryRouter })
    await waitFor(() => expect(graphAPI.estimateCost).toHaveBeenCalled())
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.queryByTestId('scene-tokens-per-reply')).not.toBeInTheDocument()
    expect(footer()).not.toHaveTextContent('TOKENS')
  })

  it('vue Graphe (20.7 lot B) : aide de gestes avant MOTS · LECTURE, un geste par morceau ; jamais en Script', () => {
    setScene()
    const { rerender } = render(<SceneStatusBar hasScene view="graphe" />, { wrapper: MemoryRouter })
    const hint = screen.getByTestId('scene-gesture-hint')
    expect(hint).toHaveTextContent('CLIC DANS LE TEXTE : ÉCRIRE · EN-TÊTE : DÉPLACER · L : TECHNIQUE')
    // Barre pleine : un geste se montre entier ou pas du tout, jamais « L : TEC… ».
    expect([...hint.children].map((gesture) => gesture.textContent?.trim())).toEqual([
      'CLIC DANS LE TEXTE : ÉCRIRE',
      '· EN-TÊTE : DÉPLACER',
      '· L : TECHNIQUE',
    ])
    const words = screen.getByTestId('scene-word-count')
    expect(hint.compareDocumentPosition(words) & window.Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    rerender(<SceneStatusBar hasScene view="script" />)
    expect(screen.queryByTestId('scene-gesture-hint')).toBeNull()
    expect(screen.getByTestId('scene-word-count')).toBeInTheDocument()

    rerender(<SceneStatusBar hasScene view="graphe" compact />)
    expect(screen.queryByTestId('scene-gesture-hint')).toBeNull()
  })

  it('invité en vue Graphe : pas d’aide de gestes (écrire est impossible)', () => {
    useAuthStore.setState({ user: { id: 'g', username: 'invité', role: 'guest', is_active: true }, isAuthenticated: true })
    setScene()
    render(<SceneStatusBar hasScene view="graphe" />, { wrapper: MemoryRouter })
    expect(screen.queryByTestId('scene-gesture-hint')).toBeNull()
    expect(screen.getByTestId('scene-word-count')).toBeInTheDocument()
  })

  it('vue Jouer (20.24) : « PARTIE · n CHOIX » juste avant MOTS, invité compris ; « Continuer » ne compte pas', () => {
    usePlayStore.getState().reset()
    setScene()
    const { rerender } = render(<SceneStatusBar hasScene view="jouer" />, { wrapper: MemoryRouter })
    const count = screen.getByTestId('scene-play-count')
    expect(count).toHaveTextContent('PARTIE · AUCUNE RÉPONSE CHOISIE')
    expect(count.nextElementSibling).toBe(screen.getByTestId('scene-word-count'))

    act(() => {
      usePlayStore.getState().choose('forgeron.json', { choiceIndex: 0 }, 'START::0')
      usePlayStore.getState().continueLinear('forgeron.json')
    })
    expect(screen.getByTestId('scene-play-count')).toHaveTextContent('PARTIE · 1 RÉPONSE CHOISIE')
    act(() => usePlayStore.getState().choose('forgeron.json', { choiceIndex: 1 }, 'X::1'))
    expect(screen.getByTestId('scene-play-count')).toHaveTextContent('PARTIE · 2 RÉPONSES CHOISIES')

    rerender(<SceneStatusBar hasScene view="script" />)
    expect(screen.queryByTestId('scene-play-count')).toBeNull()

    useAuthStore.setState({ user: { id: 'g', username: 'invité', role: 'guest', is_active: true }, isAuthenticated: true })
    rerender(<SceneStatusBar hasScene view="jouer" />)
    expect(screen.getByTestId('scene-play-count')).toHaveTextContent('PARTIE · 2 RÉPONSES CHOISIES')
    usePlayStore.getState().reset()
  })

  it('vue Jouer au téléphone (20.24 lot C) : « PARTIE · N’ÉCRIT RIEN DANS LA SCÈNE ··· n CHOIX » seuls', () => {
    usePlayStore.getState().reset()
    setScene()
    render(<SceneStatusBar hasScene compact view="jouer" />, { wrapper: MemoryRouter })
    const bar = footer()
    expect(within(bar).getByTestId('scene-play-notice')).toHaveTextContent("PARTIE · N'ÉCRIT RIEN DANS LA SCÈNE")
    expect(within(bar).getByTestId('scene-play-count')).toHaveTextContent('AUCUNE RÉPONSE CHOISIE')
    expect(within(bar).queryByTestId('scene-word-count')).toBeNull()
    act(() => usePlayStore.getState().choose('forgeron.json', { choiceIndex: 0 }, 'START::0'))
    expect(within(bar).getByTestId('scene-play-count')).toHaveTextContent('1 RÉPONSE CHOISIE')
    usePlayStore.getState().reset()
  })

  it('invité : LECTURE SEULE ··· MOTS, sans CONTEXTE ni appel d’estimation', () => {
    vi.useFakeTimers()
    useAuthStore.setState({ user: null, isAuthenticated: false })
    setScene()
    render(<SceneStatusBar hasScene />, { wrapper: MemoryRouter })
    const bar = footer()
    expect(within(bar).getByTestId('scene-read-only')).toHaveTextContent('LECTURE SEULE')
    expect(bar).not.toHaveTextContent('ENREGISTRÉ')
    expect(within(bar).queryByTestId('scene-context-count')).toBeNull()
    expect(within(bar).getByTestId('scene-word-count')).toBeInTheDocument()
    // Seule l'aide des raccourcis se clique : elle se lit en invité (story 20.14).
    expect(within(bar).getAllByRole('button').map((b) => b.dataset.testid)).toEqual(['scene-shortcuts-button'])
    elapseDebounce()
    expect(graphAPI.estimateCost).not.toHaveBeenCalled()
  })

  it('Accueil, sans scène (20.26 lot B) : le compte des scènes affichées, à droite ; jamais avec une scène', () => {
    const { rerender } = render(<SceneStatusBar hasScene={false} homeShown="2 SUR 4 AFFICHÉES" />, { wrapper: MemoryRouter })
    expect(within(footer()).getByTestId('scene-home-shown')).toHaveTextContent('2 SUR 4 AFFICHÉES')
    expect(within(footer()).queryByTestId('scene-word-count')).toBeNull()

    act(() => setScene())
    rerender(<SceneStatusBar hasScene homeShown="2 SUR 4 AFFICHÉES" />)
    expect(within(footer()).queryByTestId('scene-home-shown')).toBeNull()
  })
})

describe('SceneStatusBar — ambiance (story 20.20 lot A, board `Ambiance`)', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    useLLMStore.setState({ model: 'gpt-6.2-sol', availableModels: MODELS })
    vi.mocked(graphAPI.estimateCost).mockResolvedValue({
      estimated_cost_usd: 0.01,
      estimated_cost_eur: 0.01,
      prompt_tokens: 12_000,
      completion_tokens: 480,
      model_id: 'gpt-6.2-sol',
      provider: 'openai',
    })
    setWriter()
  })

  afterEach(() => {
    useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE } })
    vi.clearAllMocks()
  })

  const setAmbiance = (ambiance: 'pleine' | 'reduite' | 'aucune') =>
    useAppearanceStore.setState({ appearance: { ...DEFAULT_APPEARANCE, ambiance }, systemDark: true })

  it('scène teintée : « AMBIANCE PLEINE · BRAISE » avant l’espace, MOTS après', () => {
    setAmbiance('pleine')
    setScene()
    useGraphStore.setState({ scene: { ...SHEET, place: { name: 'Caravane-atelier', entryId: null, tint: 'braise' } } as never })
    render(<SceneStatusBar hasScene />, { wrapper: MemoryRouter })
    const segment = within(footer()).getByTestId('scene-ambiance-status')
    expect(segment).toHaveTextContent('AMBIANCE PLEINE · BRAISE')
    const text = footer().textContent ?? ''
    expect(text.indexOf('AMBIANCE PLEINE')).toBeLessThan(text.indexOf('MOTS'))
  })

  it('sans lieu, Réduite : « AMBIANCE RÉDUITE », sans teinte ; Accueil aussi', () => {
    setAmbiance('reduite')
    setScene()
    const { rerender } = render(<SceneStatusBar hasScene />, { wrapper: MemoryRouter })
    expect(within(footer()).getByTestId('scene-ambiance-status')).toHaveTextContent(/^AMBIANCE RÉDUITE$/)
    rerender(<SceneStatusBar hasScene={false} />)
    expect(within(footer()).getByTestId('scene-ambiance-status')).toHaveTextContent(/^AMBIANCE RÉDUITE$/)
  })

  it('Aucune : la barre du board `Main`, sans segment ; ni en mode Focus', () => {
    setAmbiance('aucune')
    setScene()
    const { rerender } = render(<SceneStatusBar hasScene />, { wrapper: MemoryRouter })
    expect(within(footer()).queryByTestId('scene-ambiance-status')).toBeNull()
    act(() => setAmbiance('pleine'))
    rerender(<SceneStatusBar hasScene focusActive />)
    expect(within(footer()).queryByTestId('scene-ambiance-status')).toBeNull()
  })
})

describe('countContextFiches', () => {
  it('compte une fois chaque fiche, y compris exemples, structures, chapitres et scènes', () => {
    const selection = {
      ...emptySelection(),
      characters_full: ['Grish'],
      characters_excerpt: ['Grish', 'L’Éthérée'],
      locations_excerpt: ['Forge'],
      dialogues_examples: ['Voknir'],
      narrative_structures: ['Trois actes'],
      chapters: ['Chapitre 1'],
      scenes: ['Scène 4', 'Scène 4'],
    }
    expect(countContextFiches(selection)).toBe(7)
  })
})

describe('formatTokensPerReply', () => {
  it('groupe en fr-FR et arrondit à la centaine', () => {
    expect(formatTokensPerReply(12_480).replace(/\s/g, ' ')).toBe('≈ 12 500 TOKENS / RÉPLIQUE')
    expect(formatTokensPerReply(640)).toBe('≈ 640 TOKENS / RÉPLIQUE')
  })
})

describe('SceneStatusBar — largeur et pointeur (README § 11 et 12)', () => {
  let viewport: ViewportMock | null = null
  beforeEach(() => {
    vi.mocked(graphAPI.estimateCost).mockReset().mockResolvedValue({
      estimated_cost_usd: 0.01,
      estimated_cost_eur: 0.01,
      prompt_tokens: 12_000,
      completion_tokens: 480,
      model_id: 'gpt-6.2-sol',
      provider: 'openai',
    })
  })
  afterEach(() => {
    viewport?.restore()
    viewport = null
  })

  it.each([
    ['tablette à la souris', 820, false],
    ['grande tablette au doigt', 1366, true],
  ])('%s (%i px) : barre et boutons de 44 px, sans chevauchement, « ? » seul', (_case, width, coarsePointer) => {
    viewport = mockViewportWidth(width, { coarsePointer })
    useGraphStore.getState().resetGraph()
    useLLMStore.setState({ model: 'gpt-6.2-sol', availableModels: MODELS })
    setWriter()
    setScene()
    render(<SceneStatusBar hasScene view="script" contextDrawerAllowed />)
    const bar = footer()
    expect(bar).toHaveStyle({ height: '44px' })
    for (const id of ['scene-health-button', 'scene-context-count', 'scene-model-button', 'scene-shortcuts-button']) {
      expect(within(bar).getByTestId(id)).toHaveStyle({ height: '44px', margin: '0px' })
    }
    expect(within(bar).getByRole('button', { name: '? RACCOURCIS' })).toHaveTextContent(/^\?$/)
    // Le popover reste ancré à son bouton : seul le téléphone le fixe aux bords.
    fireEvent.click(within(bar).getByTestId('scene-model-button'))
    expect(document.getElementById('scene-model-popover')).toHaveStyle({ position: 'absolute' })
  })

  it('sous 1280 px : TOKENS / RÉPLIQUE laisse sa place aux commandes', async () => {
    viewport = mockViewportWidth(1440)
    useGraphStore.getState().resetGraph()
    useLLMStore.setState({ model: 'gpt-6.2-sol', availableModels: MODELS })
    setWriter()
    setScene()
    render(<SceneStatusBar hasScene view="script" />)
    await waitFor(() => expect(screen.getByTestId('scene-tokens-per-reply')).toBeInTheDocument())
    act(() => viewport?.setWidth(1100))
    expect(screen.queryByTestId('scene-tokens-per-reply')).toBeNull()
  })

  it('réduite (< 768 px, lot D) : ENREGISTRÉ · PROBLÈMES · MODÈLE · ?, et aucune estimation demandée', async () => {
    viewport = mockViewportWidth(375)
    useGraphStore.getState().resetGraph()
    useLLMStore.setState({ model: 'gpt-6.2-sol', availableModels: MODELS })
    setWriter()
    setScene()
    render(<SceneStatusBar hasScene compact />, { wrapper: MemoryRouter })
    const bar = footer()
    // Story 20.18 lot A (board `Mobile`) : barre de 44 px, chaque bouton la prend toute.
    expect(bar).toHaveStyle({ height: '44px' })
    for (const id of ['scene-health-button', 'scene-model-button', 'scene-shortcuts-button']) {
      expect(within(bar).getByTestId(id)).toHaveStyle({ height: '44px' })
    }
    expect(within(bar).getByTestId('scene-shortcuts-button')).toHaveStyle({ minWidth: '44px' })
    // Santé et modèle cèdent de la largeur (libellé coupé) pour que « ? » tienne, jamais sous 44 px.
    for (const id of ['scene-health-button', 'scene-model-button']) {
      expect(within(bar).getByTestId(id).parentElement).toHaveStyle({ minWidth: '44px', flex: '0 1 auto' })
    }
    expect(bar).toHaveTextContent('ENREGISTRÉ')
    expect(within(bar).getByTestId('scene-health-button')).toBeInTheDocument()
    expect(within(bar).getByTestId('scene-model-button')).toBeInTheDocument()
    const help = within(bar).getByRole('button', { name: '? RACCOURCIS' })
    expect(help).toHaveTextContent(/^\?$/)
    fireEvent.click(help)
    expect(screen.getByRole('dialog', { name: 'Raccourcis' })).toBeInTheDocument()
    // Tenus dans une fenêtre de 375 px : fixés au-dessus de la barre, à 9 px des bords.
    expect(screen.getByRole('dialog', { name: 'Raccourcis' })).toHaveStyle({
      position: 'fixed',
      left: '9px',
      right: '9px',
      bottom: '53px',
    })
    fireEvent.click(within(bar).getByTestId('scene-health-button'))
    expect(screen.getByRole('dialog', { name: 'Santé de la scène' })).toHaveStyle({
      position: 'fixed',
      left: '9px',
      right: '9px',
      maxWidth: '394px',
    })
    fireEvent.click(within(bar).getByTestId('scene-model-button'))
    expect(document.getElementById('scene-model-popover')).toHaveStyle({
      position: 'fixed',
      left: '9px',
      maxWidth: '300px',
    })
    expect(within(bar).queryByTestId('scene-context-count')).toBeNull()
    expect(within(bar).queryByTestId('scene-tokens-per-reply')).toBeNull()
    expect(within(bar).queryByTestId('scene-word-count')).toBeNull()
    await new Promise((resolve) => setTimeout(resolve, SCENE_ESTIMATE_DEBOUNCE_MS + 50))
    expect(graphAPI.estimateCost).not.toHaveBeenCalled()
  })
  it('téléphone, vue Graphe (story 20.18 lot A) : ENREGISTRÉ · « GRAPHE · LECTURE AU TÉLÉPHONE » ··· ?', () => {
    viewport = mockViewportWidth(375)
    useGraphStore.getState().resetGraph()
    setWriter()
    setScene()
    render(<SceneStatusBar hasScene compact view="graphe" />, { wrapper: MemoryRouter })
    const bar = footer()
    expect(within(bar).getByTestId('scene-graph-phone-notice')).toHaveTextContent('GRAPHE · LECTURE AU TÉLÉPHONE')
    // ↶ ↷ écrivent encore depuis cette vue : l'état d'enregistrement reste, avant l'avis.
    expect(bar).toHaveTextContent(/^ENREGISTRÉ.*GRAPHE · LECTURE AU TÉLÉPHONE/)
    expect(within(bar).getByTestId('scene-shortcuts-button')).toHaveStyle({ height: '44px' })
    expect(within(bar).queryByTestId('scene-health-button')).toBeNull()
    expect(within(bar).queryByTestId('scene-model-button')).toBeNull()
    expect(within(bar).queryByTestId('scene-gesture-hint')).toBeNull()
  })

  it('bureau : barre de 28 px, boutons de 20', () => {
    viewport = mockViewportWidth(1440)
    useGraphStore.getState().resetGraph()
    setWriter()
    setScene()
    render(<SceneStatusBar hasScene view="graphe" />, { wrapper: MemoryRouter })
    const bar = footer()
    expect(bar).toHaveStyle({ height: '28px' })
    expect(within(bar).getByTestId('scene-health-button')).toHaveStyle({ height: '20px' })
    expect(within(bar).queryByTestId('scene-graph-phone-notice')).toBeNull()
  })
})


describe('SceneStatusBar — segment LOT (story 20.12 lot B)', () => {
  const OPEN_DOC = {
    title: 'Forgeron',
    nodes: [
      {
        id: 'START',
        line: 'Ah.',
        choices: [
          { text: 'Oui.', targetNode: 'END' },
          { text: 'Non.', targetNode: 'END' },
        ],
      },
    ],
  }
  const runningLot = {
    job_id: 'lot-1',
    dialogue_id: 'forgeron.json',
    status: 'running' as const,
    current: 1,
    total: 2,
    detail: 'START|1|-',
    cancelled: false,
    created_at: '',
    slots: [
      { key: 'START|0|-', parent_node_id: 'START', choice_index: 0 },
      { key: 'START|1|-', parent_node_id: 'START', choice_index: 1 },
    ],
    results: { 'START|0|-': { key: 'START|0|-', status: 'ok' as const, response: null } },
    prompt_tokens: 0,
    completion_tokens: 0,
    estimated_cost_eur: 0,
    spent_tokens: 0,
    spent_cost_eur: 0,
  }

  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    useLLMStore.setState({ model: 'gpt-6.2-sol', availableModels: MODELS })
    vi.mocked(graphAPI.estimateCost).mockResolvedValue({
      estimated_cost_usd: 0.01,
      estimated_cost_eur: 0.01,
      prompt_tokens: 12_000,
      completion_tokens: 480,
      model_id: 'gpt-6.2-sol',
      provider: 'openai',
    })
    setWriter()
    setScene()
    useGraphStore.setState({ document: OPEN_DOC })
    useSceneLotStore.getState().reset()
  })

  afterEach(() => {
    useSceneLotStore.getState().reset()
  })

  it('sans lot : « 2 SUITES À ÉCRIRE · CTRL+MAJ+↵ » ouvre le tiroir', () => {
    useDrawerStore.getState().setAllowed('lot', true)
    render(<SceneStatusBar hasScene lotDrawerAllowed />, { wrapper: MemoryRouter })
    const entry = screen.getByTestId('scene-lot-entry')
    expect(entry).toHaveTextContent('2 SUITES À ÉCRIRE')
    expect(entry).toHaveTextContent('CTRL+MAJ+↵')
    fireEvent.click(entry)
    expect(useDrawerStore.getState().open).toEqual({ kind: 'lot' })
  })

  it('lot en cours : « LOT · 1 / 2 », « 1 RESTANTE », INTERROMPRE', () => {
    const cancel = vi.fn().mockResolvedValue(undefined)
    useSceneLotStore.setState({ dialogueId: 'forgeron.json', job: runningLot, cancel })
    render(<SceneStatusBar hasScene lotDrawerAllowed />, { wrapper: MemoryRouter })
    const status = screen.getByTestId('scene-lot-status')
    expect(status).toHaveTextContent('LOT · 1 / 2')
    expect(status).toHaveTextContent('1 RESTANTE')
    expect(status).not.toHaveTextContent('1 RESTANTES')
    fireEvent.click(screen.getByTestId('scene-lot-interrupt'))
    expect(cancel).toHaveBeenCalled()
  })

  it('téléphone, vue Graphe (20.18 lot A) : le segment LOT reste, avant « GRAPHE · LECTURE AU TÉLÉPHONE »', () => {
    useSceneLotStore.setState({ dialogueId: 'forgeron.json', job: runningLot })
    render(<SceneStatusBar hasScene compact view="graphe" />, { wrapper: MemoryRouter })
    const status = screen.getByTestId('scene-lot-status')
    expect(status).toHaveTextContent('LOT · 1 / 2')
    expect(status.compareDocumentPosition(screen.getByTestId('scene-graph-phone-notice'))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
  })

  it('lot terminé avec une erreur : « LOT TERMINÉ — 1 / 2 », comme le tiroir', () => {
    useSceneLotStore.setState({
      dialogueId: 'forgeron.json',
      job: {
        ...runningLot,
        status: 'completed',
        current: 2,
        detail: '',
        results: { ...runningLot.results, 'START|1|-': { key: 'START|1|-', status: 'error' as const, response: null } },
      },
    })
    render(<SceneStatusBar hasScene lotDrawerAllowed />, { wrapper: MemoryRouter })
    expect(screen.getByTestId('scene-lot-status')).toHaveTextContent('LOT TERMINÉ — 1 / 2')
  })

  it('lot terminé avec des répliques À VALIDER : REVOIR ouvre la revue (lot C) ; jamais au téléphone', () => {
    const openReview = vi.fn()
    useGraphStore.setState({
      nodes: [{ id: 'lot-a', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { status: 'pending' } }] as never,
    })
    const done = {
      ...runningLot,
      status: 'completed' as const,
      current: 2,
      detail: '',
      results: { 'START|0|-': { key: 'START|0|-', status: 'ok' as const, response: { node: { id: 'lot-a' }, suggested_connections: [], parent_node_id: 'START' } } },
    }
    useSceneLotStore.setState({ dialogueId: 'forgeron.json', job: done, openReview })
    const { unmount } = render(<SceneStatusBar hasScene lotDrawerAllowed />, { wrapper: MemoryRouter })
    expect(screen.getByTestId('scene-lot-status')).toHaveTextContent('1 À VALIDER')
    fireEvent.click(screen.getByTestId('scene-lot-status-review'))
    expect(openReview).toHaveBeenCalled()
    unmount()
    render(<SceneStatusBar hasScene compact lotDrawerAllowed={false} />, { wrapper: MemoryRouter })
    expect(screen.queryByTestId('scene-lot-status-review')).not.toBeInTheDocument()
  })

  it('appel interrompu pas encore arrivé : REPRENDRE désactivé', () => {
    useSceneLotStore.setState({
      dialogueId: 'forgeron.json',
      job: { ...runningLot, status: 'cancelled', detail: '', busy: true },
    })
    render(<SceneStatusBar hasScene lotDrawerAllowed />, { wrapper: MemoryRouter })
    expect(screen.getByTestId('scene-lot-resume')).toBeDisabled()
  })

  it('lot interrompu : « LOT INTERROMPU — 1 / 2 » et REPRENDRE', () => {
    useSceneLotStore.setState({ dialogueId: 'forgeron.json', job: { ...runningLot, status: 'cancelled', detail: '' } })
    render(<SceneStatusBar hasScene lotDrawerAllowed />, { wrapper: MemoryRouter })
    expect(screen.getByTestId('scene-lot-status')).toHaveTextContent('LOT INTERROMPU — 1 / 2')
    expect(screen.getByTestId('scene-lot-resume')).toBeInTheDocument()
  })

  it('téléphone : l’avancement seul, ni entrée ni bouton', () => {
    useSceneLotStore.setState({ dialogueId: 'forgeron.json', job: runningLot })
    render(<SceneStatusBar hasScene compact lotDrawerAllowed={false} />, { wrapper: MemoryRouter })
    expect(screen.getByTestId('scene-lot-status')).toHaveTextContent('LOT · 1 / 2')
    expect(screen.queryByTestId('scene-lot-toggle')).not.toBeInTheDocument()
    expect(screen.queryByTestId('scene-lot-interrupt')).not.toBeInTheDocument()
  })

  it('invité : ni entrée ni tiroir', () => {
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true }, isAuthenticated: true })
    render(<SceneStatusBar hasScene lotDrawerAllowed />, { wrapper: MemoryRouter })
    expect(screen.queryByTestId('scene-lot-entry')).not.toBeInTheDocument()
  })

  it('lot d’une autre scène : rien', () => {
    useSceneLotStore.setState({ dialogueId: 'autre.json', job: { ...runningLot, dialogue_id: 'autre.json' } })
    render(<SceneStatusBar hasScene lotDrawerAllowed />, { wrapper: MemoryRouter })
    expect(screen.queryByTestId('scene-lot-status')).not.toBeInTheDocument()
  })
})
