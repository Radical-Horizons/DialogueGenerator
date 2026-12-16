/**
 * Barre d'état complète (story 20.5, lot B) : matrice d'entrée de la spec.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { Node } from 'reactflow'
import * as graphAPI from '../../../api/graph'
import { useAuthStore } from '../../../store/authStore'
import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { useLLMStore } from '../../../store/llmStore'
import { usePlayStore } from '../../../store/playStore'
import { useSceneLotStore } from '../../../store/sceneLotStore'
import type { ValidationErrorDetail } from '../../../types/graph'
import { SCENE_ESTIMATE_DEBOUNCE_MS, countContextFiches } from '../../../hooks/useSceneReplyEstimate'
import { emptySelection } from '../../../utils/sceneSheet'
import { formatGraphWarningBadgeLabel, summarizeGraphValidationWarnings } from '../../../utils/graphValidationSummary'
import { GRAPH_GESTURE_HINT, SceneStatusBar } from './SceneStatusBar'
import { formatTokensPerReply } from './statusBarStyles'
import { summarizeSceneHealth } from './sceneHealth'

vi.mock('../../../api/graph', () => ({ estimateCost: vi.fn() }))
vi.mock('../../../api/config', () => ({ listLLMModels: vi.fn().mockResolvedValue({ models: [] }) }))

const MODELS = [
  {
    api_identifier: 'gpt-6.2-sol',
    display_name: 'GPT-6.2 Sol',
    client_type: 'openai' as const,
    parameters: { default_temperature: 0.7, max_tokens: 4096 },
  },
  {
    api_identifier: 'gpt-6-luna',
    display_name: 'GPT-6 Luna',
    client_type: 'openai' as const,
    parameters: { default_temperature: 0.7, max_tokens: 4096 },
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
}

function setWriter() {
  useAuthStore.setState({
    user: { id: 'w', username: 'marc', role: 'writer', is_active: true },
    isAuthenticated: true,
  })
}

const footer = () => screen.getByRole('contentinfo', { name: 'État de la scène' })

describe('SceneStatusBar (story 20.5, lot B)', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    useLLMStore.setState({ model: 'gpt-6.2-sol', provider: 'openai', availableModels: MODELS })
    vi.mocked(graphAPI.estimateCost).mockResolvedValue({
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
    render(<SceneStatusBar hasScene />)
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

  it('3 erreurs et 2 avertissements : « 3 ERREURS », popover à deux groupes', () => {
    setScene([
      problem('error', 'START', 'Réponse reliée à une réplique introuvable'),
      problem('error', 'node-1', 'Réponse vide reliée à une suite'),
      problem('error', 'ghost', 'Réplique supprimée'),
      problem('warning', 'node-1', 'Réplique vide'),
      problem('warning', 'START', 'Autre avertissement'),
    ])
    render(<SceneStatusBar hasScene />)
    const button = screen.getByTestId('scene-health-button')
    expect(button).toHaveTextContent('3 ERREURS')
    fireEvent.click(button)
    const dialog = screen.getByRole('dialog', { name: 'Santé de la scène' })
    expect(dialog).toHaveTextContent('ERREURS · 3')
    expect(dialog).toHaveTextContent('AVERTISSEMENTS · 2 — CALCULÉS EN CONTINU')
    expect(within(dialog).getAllByTestId('scene-health-problem')).toHaveLength(5)
    // Réplique introuvable : pas de « aller à ».
    expect(within(dialog).getAllByRole('button', { name: /^aller à « / })).toHaveLength(4)
    expect(within(dialog).getAllByRole('button', { name: 'aller à « Bien. »' })).toHaveLength(2)
  })

  it('avertissements seuls : « 2 AVERTISSEMENTS »', () => {
    setScene([problem('warning', 'node-1', 'Réplique vide'), problem('warning', 'START', 'Autre')])
    render(<SceneStatusBar hasScene />)
    expect(screen.getByTestId('scene-health-button')).toHaveTextContent('2 AVERTISSEMENTS')
  })

  it('branche orpheline : même libellé que le badge du graphe, en capitales', () => {
    const nodes = [...NODES, dialogueNode('orphan', 'Perdu.'), dialogueNode('lost', 'Plus loin.')]
    const edges = [
      { id: 'e', source: 'START', target: 'node-1' },
      { id: 'o', source: 'orphan', target: 'lost' },
    ]
    const warnings: ValidationErrorDetail[] = [
      { type: 'orphan_node', severity: 'warning', node_id: 'orphan', message: 'Orphelin' },
      { type: 'unreachable_node', severity: 'warning', node_id: 'orphan', message: 'Inaccessible' },
      { type: 'unreachable_node', severity: 'warning', node_id: 'lost', message: 'Inaccessible' },
    ]
    setScene(warnings)
    useGraphStore.setState({ nodes, edges })
    render(<SceneStatusBar hasScene />)
    const badge = formatGraphWarningBadgeLabel(summarizeGraphValidationWarnings(nodes, edges, warnings, []))
    expect(badge).toBe('1 branche déconnectée')
    const button = screen.getByTestId('scene-health-button')
    expect(button).toHaveTextContent(badge.toUpperCase())
    fireEvent.click(button)
    expect(screen.getByRole('dialog', { name: 'Santé de la scène' })).toHaveTextContent(
      'AVERTISSEMENTS · 3 — CALCULÉS EN CONTINU',
    )
  })

  it('cycle sans node_id : la ligne vise la première réplique du cycle', () => {
    setScene([
      {
        type: 'cycle_detected',
        severity: 'warning',
        message: 'Cycle',
        cycle_id: 'c1',
        cycle_nodes: ['node-1', 'START'],
      },
    ])
    render(<SceneStatusBar hasScene />)
    fireEvent.click(screen.getByTestId('scene-health-button'))
    fireEvent.click(screen.getByRole('button', { name: 'aller à « Bien. »' }))
    expect(useGraphStore.getState().selectedNodeId).toBe('node-1')
  })

  it('graphe sain : « AUCUN PROBLÈME », popover avec phrase vide', () => {
    setScene()
    render(<SceneStatusBar hasScene />)
    fireEvent.click(screen.getByTestId('scene-health-button'))
    expect(screen.getByRole('dialog', { name: 'Santé de la scène' })).toHaveTextContent(
      'Aucune erreur ni avertissement.',
    )
  })

  it('« aller à » sélectionne et centre le nœud, puis ferme le popover', () => {
    setScene([problem('error', 'node-1', 'Réponse vide reliée à une suite')])
    const focusNode = vi.spyOn(useGraphViewStore.getState(), 'focusNode')
    try {
      render(<SceneStatusBar hasScene />)
      fireEvent.click(screen.getByTestId('scene-health-button'))
      fireEvent.click(screen.getByRole('button', { name: 'aller à « Bien. »' }))
      expect(useGraphStore.getState().selectedNodeId).toBe('node-1')
      expect(focusNode).toHaveBeenCalledWith('node-1')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    } finally {
      focusNode.mockRestore()
    }
  })

  it('ÉCHAP ferme le popover sans propager et rend le focus à son bouton', () => {
    setScene()
    const outer = vi.fn()
    window.addEventListener('keydown', outer)
    render(<SceneStatusBar hasScene />)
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
    render(<SceneStatusBar hasScene />)
    const button = screen.getByTestId('scene-model-button')
    fireEvent.click(button)
    fireEvent.click(screen.getByRole('button', { name: /GPT-6 Luna/ }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(button).toHaveFocus()
  })

  it('changer de modèle : libellé changé, estimation relancée avec ce modèle', async () => {
    setScene()
    render(<SceneStatusBar hasScene />)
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
    render(<SceneStatusBar hasScene />)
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

  it('ni frappe ni glisser ne relancent l’estimation', () => {
    vi.useFakeTimers()
    setScene()
    render(<SceneStatusBar hasScene />)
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
    render(<SceneStatusBar hasScene />)
    await waitFor(() => expect(graphAPI.estimateCost).toHaveBeenCalled())
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.queryByTestId('scene-tokens-per-reply')).not.toBeInTheDocument()
    expect(footer()).not.toHaveTextContent('TOKENS')
  })

  it('vue Graphe (20.7 lot B) : aide de gestes entre l’espace flexible et MOTS · LECTURE ; jamais en Script', () => {
    setScene()
    const { rerender } = render(<SceneStatusBar hasScene view="graphe" />)
    const hint = screen.getByTestId('scene-gesture-hint')
    expect(hint).toHaveTextContent('CLIC DANS LE TEXTE : ÉCRIRE · EN-TÊTE : DÉPLACER · L : TECHNIQUE')
    expect(hint.textContent).toBe(GRAPH_GESTURE_HINT)
    const words = screen.getByTestId('scene-word-count')
    expect(hint.compareDocumentPosition(words) & window.Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect((hint.previousElementSibling as HTMLElement | null)?.style.flex).toMatch(/^1/)

    rerender(<SceneStatusBar hasScene view="script" />)
    expect(screen.queryByTestId('scene-gesture-hint')).toBeNull()
    expect(screen.getByTestId('scene-word-count')).toBeInTheDocument()

    rerender(<SceneStatusBar hasScene view="graphe" compact />)
    expect(screen.queryByTestId('scene-gesture-hint')).toBeNull()
  })

  it('invité en vue Graphe : pas d’aide de gestes (écrire est impossible)', () => {
    useAuthStore.setState({ user: { id: 'g', username: 'invité', role: 'guest', is_active: true }, isAuthenticated: true })
    setScene()
    render(<SceneStatusBar hasScene view="graphe" />)
    expect(screen.queryByTestId('scene-gesture-hint')).toBeNull()
    expect(screen.getByTestId('scene-word-count')).toBeInTheDocument()
  })

  it('vue Jouer (20.24) : « PARTIE · n CHOIX » juste avant MOTS, invité compris ; « Continuer » ne compte pas', () => {
    usePlayStore.getState().reset()
    setScene()
    const { rerender } = render(<SceneStatusBar hasScene view="jouer" />)
    const count = screen.getByTestId('scene-play-count')
    expect(count).toHaveTextContent('PARTIE · AUCUN CHOIX')
    expect(count.nextElementSibling).toBe(screen.getByTestId('scene-word-count'))

    act(() => {
      usePlayStore.getState().choose('forgeron.json', { choiceIndex: 0 }, 'START::0')
      usePlayStore.getState().continueLinear('forgeron.json')
    })
    expect(screen.getByTestId('scene-play-count')).toHaveTextContent('PARTIE · 1 CHOIX')
    act(() => usePlayStore.getState().choose('forgeron.json', { choiceIndex: 1 }, 'X::1'))
    expect(screen.getByTestId('scene-play-count')).toHaveTextContent('PARTIE · 2 CHOIX')

    rerender(<SceneStatusBar hasScene view="script" />)
    expect(screen.queryByTestId('scene-play-count')).toBeNull()

    useAuthStore.setState({ user: { id: 'g', username: 'invité', role: 'guest', is_active: true }, isAuthenticated: true })
    rerender(<SceneStatusBar hasScene view="jouer" />)
    expect(screen.getByTestId('scene-play-count')).toHaveTextContent('PARTIE · 2 CHOIX')
    usePlayStore.getState().reset()
  })

  it('vue Jouer au téléphone (20.24 lot C) : « PARTIE · N’ÉCRIT RIEN DANS LA SCÈNE ··· n CHOIX » seuls', () => {
    usePlayStore.getState().reset()
    setScene()
    render(<SceneStatusBar hasScene compact view="jouer" />)
    const bar = footer()
    expect(within(bar).getByTestId('scene-play-notice')).toHaveTextContent("PARTIE · N'ÉCRIT RIEN DANS LA SCÈNE")
    expect(within(bar).getByTestId('scene-play-count')).toHaveTextContent('AUCUN CHOIX')
    expect(within(bar).queryByTestId('scene-word-count')).toBeNull()
    act(() => usePlayStore.getState().choose('forgeron.json', { choiceIndex: 0 }, 'START::0'))
    expect(within(bar).getByTestId('scene-play-count')).toHaveTextContent('1 CHOIX')
    usePlayStore.getState().reset()
  })

  it('invité : LECTURE SEULE · CONTEXTE ··· MOTS, aucun appel d’estimation', () => {
    vi.useFakeTimers()
    useAuthStore.setState({ user: null, isAuthenticated: false })
    setScene()
    render(<SceneStatusBar hasScene />)
    const bar = footer()
    expect(within(bar).getByTestId('scene-read-only')).toHaveTextContent('LECTURE SEULE')
    expect(bar).not.toHaveTextContent('ENREGISTRÉ')
    expect(within(bar).getByTestId('scene-context-count')).toHaveTextContent('CONTEXTE · 2 FICHES')
    expect(within(bar).getByTestId('scene-word-count')).toBeInTheDocument()
    expect(within(bar).queryAllByRole('button')).toHaveLength(0)
    elapseDebounce()
    expect(graphAPI.estimateCost).not.toHaveBeenCalled()
  })

  it('Accueil, sans scène (20.26 lot B) : le compte des scènes affichées, à droite ; jamais avec une scène', () => {
    const { rerender } = render(<SceneStatusBar hasScene={false} homeShown="2 SUR 4 AFFICHÉES" />)
    expect(within(footer()).getByTestId('scene-home-shown')).toHaveTextContent('2 SUR 4 AFFICHÉES')
    expect(within(footer()).queryByTestId('scene-word-count')).toBeNull()

    act(() => setScene())
    rerender(<SceneStatusBar hasScene homeShown="2 SUR 4 AFFICHÉES" />)
    expect(within(footer()).queryByTestId('scene-home-shown')).toBeNull()
  })
})

describe('summarizeSceneHealth', () => {
  it('exclut les cycles marqués intentionnels', () => {
    const cycle: ValidationErrorDetail = {
      type: 'cycle_detected',
      severity: 'warning',
      message: 'Cycle',
      cycle_id: 'c1',
      cycle_nodes: ['START', 'node-1'],
    }
    expect(summarizeSceneHealth(NODES, [], [cycle], ['c1']).label).toBe('AUCUN PROBLÈME')
    expect(summarizeSceneHealth(NODES, [], [cycle], []).label).toBe('1 AVERTISSEMENT')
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

  it('réduite (< 768 px, lot D) : ENREGISTRÉ · PROBLÈMES · MODÈLE · ?, et aucune estimation demandée', async () => {
    useGraphStore.getState().resetGraph()
    useLLMStore.setState({ model: 'gpt-6.2-sol', provider: 'openai', availableModels: MODELS })
    setWriter()
    setScene()
    render(<SceneStatusBar hasScene compact />)
    const bar = footer()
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
      bottom: '37px',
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
    spent_cost_eur: 0,
  }

  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    useLLMStore.setState({ model: 'gpt-6.2-sol', provider: 'openai', availableModels: MODELS })
    vi.mocked(graphAPI.estimateCost).mockResolvedValue({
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
    const openDrawer = vi.fn()
    useSceneLotStore.setState({ openDrawer })
    render(<SceneStatusBar hasScene lotDrawerAllowed />)
    const entry = screen.getByTestId('scene-lot-entry')
    expect(entry).toHaveTextContent('2 SUITES À ÉCRIRE')
    expect(entry).toHaveTextContent('CTRL+MAJ+↵')
    fireEvent.click(entry)
    expect(openDrawer).toHaveBeenCalled()
  })

  it('lot en cours : « LOT · 1 / 2 », « 1 RESTANTE », INTERROMPRE', () => {
    const cancel = vi.fn().mockResolvedValue(undefined)
    useSceneLotStore.setState({ dialogueId: 'forgeron.json', job: runningLot, cancel })
    render(<SceneStatusBar hasScene lotDrawerAllowed />)
    const status = screen.getByTestId('scene-lot-status')
    expect(status).toHaveTextContent('LOT · 1 / 2')
    expect(status).toHaveTextContent('1 RESTANTE')
    expect(status).not.toHaveTextContent('1 RESTANTES')
    fireEvent.click(screen.getByTestId('scene-lot-interrupt'))
    expect(cancel).toHaveBeenCalled()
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
    render(<SceneStatusBar hasScene lotDrawerAllowed />)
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
    const { unmount } = render(<SceneStatusBar hasScene lotDrawerAllowed />)
    expect(screen.getByTestId('scene-lot-status')).toHaveTextContent('1 À VALIDER')
    fireEvent.click(screen.getByTestId('scene-lot-status-review'))
    expect(openReview).toHaveBeenCalled()
    unmount()
    render(<SceneStatusBar hasScene compact lotDrawerAllowed={false} />)
    expect(screen.queryByTestId('scene-lot-status-review')).not.toBeInTheDocument()
  })

  it('appel interrompu pas encore arrivé : REPRENDRE désactivé', () => {
    useSceneLotStore.setState({
      dialogueId: 'forgeron.json',
      job: { ...runningLot, status: 'cancelled', detail: '', busy: true },
    })
    render(<SceneStatusBar hasScene lotDrawerAllowed />)
    expect(screen.getByTestId('scene-lot-resume')).toBeDisabled()
  })

  it('lot interrompu : « LOT INTERROMPU — 1 / 2 » et REPRENDRE', () => {
    useSceneLotStore.setState({ dialogueId: 'forgeron.json', job: { ...runningLot, status: 'cancelled', detail: '' } })
    render(<SceneStatusBar hasScene lotDrawerAllowed />)
    expect(screen.getByTestId('scene-lot-status')).toHaveTextContent('LOT INTERROMPU — 1 / 2')
    expect(screen.getByTestId('scene-lot-resume')).toBeInTheDocument()
  })

  it('téléphone : l’avancement seul, ni entrée ni bouton', () => {
    useSceneLotStore.setState({ dialogueId: 'forgeron.json', job: runningLot })
    render(<SceneStatusBar hasScene compact lotDrawerAllowed={false} />)
    expect(screen.getByTestId('scene-lot-status')).toHaveTextContent('LOT · 1 / 2')
    expect(screen.queryByTestId('scene-lot-toggle')).not.toBeInTheDocument()
    expect(screen.queryByTestId('scene-lot-interrupt')).not.toBeInTheDocument()
  })

  it('invité : ni entrée ni tiroir', () => {
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true }, isAuthenticated: true })
    render(<SceneStatusBar hasScene lotDrawerAllowed />)
    expect(screen.queryByTestId('scene-lot-entry')).not.toBeInTheDocument()
  })

  it('lot d’une autre scène : rien', () => {
    useSceneLotStore.setState({ dialogueId: 'autre.json', job: { ...runningLot, dialogue_id: 'autre.json' } })
    render(<SceneStatusBar hasScene lotDrawerAllowed />)
    expect(screen.queryByTestId('scene-lot-status')).not.toBeInTheDocument()
  })
})
