/**
 * Le graphe monté dans l'enveloppe d'une scène (`SceneShell`) : chargement, emplacement à écrire,
 * outils en panneaux flottants, vue Jouer. La relecture de la liste des scènes après une écriture
 * est renvoyée à l'enveloppe.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import * as dialogueLoader from '../hooks/useDialogueLoader'
import * as graphToolbar from '../hooks/useGraphToolbar'
import * as batchOps from '../hooks/useBatchOperations'
import { GraphEditor } from '../components/graph/GraphEditor'
import { makeMockGraphToolbar } from '../testFixtures/graphToolbar'
import { useGraphStore } from '../store/graphStore'
import { toTextCardsWorkingLayout } from '../utils/syncDocLayout'
import { useGraphViewStore } from '../store/graphViewStore'
import { useAuthStore } from '../store/authStore'
import { useWriteSlotStore } from '../store/writeSlotStore'
import { toastManager } from '../store/toastStore'
import { useTemplateSessionStore } from '../store/templateSessionStore'
import { mockViewportWidth } from '../test/mockViewportWidth'

vi.mock('../components/context/ContextRulesEditor', () => ({
  ContextRulesEditor: () => <div data-testid="context-rules-editor" />,
}))
vi.mock('../components/usage/DialogueCostBreakdown', () => ({
  DialogueCostBreakdown: () => <div data-testid="dialogue-cost-breakdown" />,
}))

const realUseGraphToolbar = graphToolbar.useGraphToolbar

function mountGraphEditor(
  props: Partial<Parameters<typeof GraphEditor>[0]> = {},
  {
    realToolbar = false,
    realToolbarOverrides = { showAutoLayoutDropdown: true },
    toolbar,
    loader,
  }: {
    loader?: Partial<ReturnType<typeof dialogueLoader.useDialogueLoader>>
    realToolbar?: boolean
    realToolbarOverrides?: Parameters<typeof makeMockGraphToolbar>[0]
    toolbar?: Parameters<typeof makeMockGraphToolbar>[0]
  } = {},
) {
  const useLoader = vi.spyOn(dialogueLoader, 'useDialogueLoader').mockReturnValue({
    isLoadingDialogue: false,
    activeDialogueFilename: 'forgeron.json',
    hasActiveDialogue: true,
    ...loader,
  })
  if (realToolbar) {
    // Vrai hook (direction suivie), un menu tenu ouvert (« Disposer ▾ » par défaut).
    vi.spyOn(graphToolbar, 'useGraphToolbar').mockImplementation((...args) => ({
      ...realUseGraphToolbar(...args),
      ...realToolbarOverrides,
    }))
  } else {
    vi.spyOn(graphToolbar, 'useGraphToolbar').mockReturnValue(makeMockGraphToolbar(toolbar))
  }
  vi.spyOn(batchOps, 'useBatchOperations').mockReturnValue({
    handleBatchDeleteSelection: () => {},
    handleBatchTagSelection: () => {},
    handleBatchValidateSelection: async () => {},
    showValidationReportForSelection: false,
    setShowValidationReportForSelection: () => {},
  })

  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/scene?scene=forgeron&vue=graphe']}>
        <GraphEditor onShowGraphView={() => {}} {...props} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return useLoader
}

describe('GraphEditor', () => {
  beforeEach(() => {
    window.localStorage.clear()
    useGraphViewStore.setState({ nodeEditRequest: null })
    useGraphStore.getState().resetGraph()
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    useAuthStore.setState({ user: null, isAuthenticated: false })
  })

  it('chargement en scène : « CHARGEMENT · n RÉPLIQUES » et filets, pas « Chargement du graphe... » (20.10)', () => {
    mountGraphEditor(
      { sceneReplyCount: 19 },
      { loader: { isLoadingDialogue: true, hasActiveDialogue: false } },
    )
    expect(within(screen.getByTestId('scene-loading')).getByRole('status')).toHaveTextContent('CHARGEMENT · 19 RÉPLIQUES')
    expect(screen.queryByText(/Chargement du graphe/)).toBeNull()
    expect(screen.queryByTestId('graph-empty-state')).toBeNull()
  })

  it('sans dialogue : étiquette « Graphe » et une phrase qui mène à l’Accueil, sans emoji ni icône', () => {
    mountGraphEditor({}, { loader: { hasActiveDialogue: false, activeDialogueFilename: null } })
    const empty = screen.getByTestId('graph-empty-state')
    expect(empty).toHaveTextContent(/^Graphe/)
    expect(empty).toHaveTextContent(
      "Choisissez une scène dans la liste à gauche, ou ouvrez-en une depuis l'Accueil : son graphe s'affichera ici",
    )
    expect(within(empty).getByRole('link', { name: "l'Accueil" })).toHaveAttribute('href', '/scene')
    expect(empty.textContent ?? '').not.toMatch(/\p{Extended_Pictographic}/u)
    expect(empty.querySelector('svg, img')).toBeNull()
  })

  it('contexte abandonné par une génération : un avertissement par signalement, même texte compris', () => {
    const show = vi.spyOn(toastManager, 'show')
    mountGraphEditor()
    const warn = () => act(() => useTemplateSessionStore.getState().setContextDroppingWarning('Lore dans le mauvais champ'))
    const warned = () => show.mock.calls.filter(([message, type]) => message === 'Lore dans le mauvais champ' && type === 'warning')

    warn()
    expect(warned()).toHaveLength(1)
    expect(useTemplateSessionStore.getState().contextDroppingWarning).toBeNull()

    warn()
    expect(warned()).toHaveLength(2)
  })

  it('suppression et relecture de la liste sont renvoyées à l’enveloppe', () => {
    const onDialogueListChanged = vi.fn()
    const onActiveDialogueDeleted = vi.fn()
    const useLoader = mountGraphEditor({ onDialogueListChanged, onActiveDialogueDeleted })
    expect(useLoader.mock.lastCall?.[2]).toEqual({ onDialogueListChanged, onActiveDialogueDeleted })
  })

  it('journal retrouvé pour le dialogue ouvert : le bandeau de reprise est monté sur le graphe (20.28)', () => {
    useAuthStore.setState({ user: { id: 'ana', username: 'ana', role: 'writer', is_active: true } })
    useGraphStore.setState({
      documentId: 'forgeron',
      journalRecovery: {
        documentId: 'forgeron',
        conflict: false,
        base: null,
        entry: {
          userId: 'ana',
          documentId: 'forgeron',
          seq: 4,
          baseRevision: 3,
          savedAt: Date.now(),
          document: { schemaVersion: '1.2.0', nodes: [] },
          scene: null,
          layout: {},
          flagBindings: [],
        },
      },
    })
    mountGraphEditor()
    expect(screen.getByTestId('graph-canvas')).toContainElement(
      screen.getByTestId('journal-recovery-banner'),
    )
  })

  it('graphe quitté : son historique d’annulation est vidé, un « Annuler » tardif n’y écrit rien', () => {
    mountGraphEditor()
    act(() => useGraphStore.getState()._pushUndoSnapshot())
    expect(useGraphStore.getState().canUndo()).toBe(true)
    cleanup()
    expect(useGraphStore.getState().canUndo()).toBe(false)
  })

  it.each([
    ['LR', 'De gauche à droite'],
    ['TB', "De haut en bas (ordre d'avant)"],
  ] as const)('« Disposer ▾ » en scène : deux options, direction enregistrée %s choisie', (direction, label) => {
    useGraphStore.setState({
      layout: toTextCardsWorkingLayout({ nodes: {}, nodesLR: {}, nodesLRDirection: direction }),
    })
    mountGraphEditor({}, { realToolbar: true })

    // Le menu porte aussi l'espacement (Compact / Normal / Large) avant les directions.
    const options = within(screen.getByRole('listbox', { name: 'Direction du layout' })).getAllByRole('option')
    const directions = options.slice(3)
    expect(directions.map((option) => option.textContent?.trim())).toEqual([
      'De gauche à droite',
      "De haut en bas (ordre d'avant)",
    ])
    expect(directions.filter((option) => option.getAttribute('aria-selected') === 'true')).toEqual([
      screen.getByRole('option', { name: label }),
    ])
  })

  const testedStart = (choices: Array<Record<string, unknown>>) =>
    useGraphStore.setState({
      documentId: 'forgeron',
      canEditDocument: true,
      nodes: [
        { id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { id: 'START', speaker: 'Grish', line: 's', choices } },
      ],
      selectedNodeId: 'START',
      selectedNodeIds: ['START'],
    })

  it('« Voir le prompt » : la fenêtre est montée une fois par le graphe d’une scène', async () => {
    useGraphStore.setState({
      documentId: 'forgeron.json',
      nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { id: 'START', speaker: 'Grish', line: 'Oui.' } }],
    })
    // Texte sans appel enregistré (modèle factice) : reconstruit sans interroger le serveur.
    useWriteSlotStore.setState({
      replies: {
        'forgeron.json|START': {
          dialogueId: 'forgeron.json',
          nodeId: 'START',
          source: { kind: 'opening', speaker: 'Grish' },
          options: [{ title: '', line: 'Oui.', choices: [], instructions: '', costUsd: 0, durationMs: 0, callId: null, received: { line: 'Oui.', choices: {} } }],
          shown: 0,
          folded: false,
        },
      },
    })
    mountGraphEditor()
    act(() => useGraphViewStore.getState().openPromptViewer('START'))
    expect(await screen.findByRole('dialog', { name: 'PROMPT RECONSTRUIT' })).toBeInTheDocument()
    expect(screen.getAllByTestId('prompt-viewer')).toHaveLength(1)
  })

  describe('gestes de génération → emplacement à écrire (20.11 lot D)', () => {
    beforeEach(() => {
      useWriteSlotStore.getState().reset()
      useGraphViewStore.getState().clearWriteSlotRequest()
      useAuthStore.setState({ user: { id: '1', username: 'admin', role: 'admin' } as never })
    })
    afterEach(() => {
      useWriteSlotStore.getState().reset()
      vi.restoreAllMocks()
    })

    it('« Générer nœud » sans réponse visée : emplacement sur la première cible ouverte', () => {
      testedStart([
        { choiceId: 'c0', text: 'Forcer', test: 'Force:12' },
        { choiceId: 'c1', text: 'Saluer' },
      ])
      mountGraphEditor()
      act(() => useGraphViewStore.getState().requestWriteSlot('START'))
      expect(useWriteSlotStore.getState().graphSlot).toMatchObject({
        dialogueId: 'forgeron',
        target: { parentNodeId: 'START', choiceIndex: 1, outcome: null },
      })
      expect(useGraphViewStore.getState().writeSlotRequest).toBeNull()
    })

    it('réponse testée sans issue écrite : « 4 ISSUES », emplacement de groupe', () => {
      testedStart([{ choiceId: 'c0', text: 'Forcer', test: 'Force:12' }])
      mountGraphEditor()
      act(() => useGraphViewStore.getState().requestWriteSlot('START'))
      expect(useWriteSlotStore.getState().graphSlot?.target).toMatchObject({ choiceIndex: 0, outcome: null })
    })

    it('téléphone (20.18 lot A) : ni emplacement de carte ni bascule vers le graphe en lecture, toast « rien à écrire »', () => {
      const viewport = mockViewportWidth(375)
      try {
        const show = vi.spyOn(toastManager, 'show')
        testedStart([{ choiceId: 'c1', text: 'Saluer' }])
        mountGraphEditor()
        const reveals = useGraphViewStore.getState().revealGraphRequests
        act(() => useGraphViewStore.getState().requestWriteSlot('START', 0))
        expect(useWriteSlotStore.getState().graphSlot).toBeNull()
        expect(useGraphViewStore.getState().revealGraphRequests).toBe(reveals)
        expect(show.mock.calls.map(([message]) => message)).toContain('Rien à écrire sur cette réplique')
      } finally {
        viewport.restore()
      }
    })

    it('rien à écrire : toast, aucun emplacement', () => {
      const show = vi.spyOn(toastManager, 'show')
      useGraphStore.setState({
        documentId: 'forgeron',
        canEditDocument: true,
        nodes: [
          {
            id: 'START',
            type: 'dialogueNode',
            position: { x: 0, y: 0 },
            data: { id: 'START', line: 's', choices: [{ choiceId: 'c0', text: 'Fin', targetNode: 'END', intendedEnd: true }] },
          },
        ],
      })
      mountGraphEditor()
      act(() => useGraphViewStore.getState().requestWriteSlot('START'))
      expect(useWriteSlotStore.getState().graphSlot).toBeNull()
      expect(show.mock.calls.map(([message]) => message)).toContain('Rien à écrire sur cette réplique')
    })

    it('barre de test aux 4 issues écrites : « Rien à écrire », aucun emplacement de groupe', () => {
      const show = vi.spyOn(toastManager, 'show')
      const written = {
        testCriticalFailureNode: 'node-x',
        testFailureNode: 'node-x',
        testSuccessNode: 'node-x',
        testCriticalSuccessNode: 'node-x',
      }
      useGraphStore.setState({
        documentId: 'forgeron',
        canEditDocument: true,
        nodes: [
          {
            id: 'START',
            type: 'dialogueNode',
            position: { x: 0, y: 0 },
            data: { id: 'START', line: 's', choices: [{ choiceId: 'c0', text: 'Forcer', test: 'Force:12', ...written }] },
          },
          { id: 'node-x', type: 'dialogueNode', position: { x: 400, y: 0 }, data: { id: 'node-x', line: 'x' } },
        ],
      })
      mountGraphEditor()
      act(() => useGraphViewStore.getState().requestWriteSlot('START', 0))
      expect(useWriteSlotStore.getState().graphSlot).toBeNull()
      expect(show.mock.calls.map(([message]) => message)).toContain('Rien à écrire sur cette réplique')
    })

    it('résultat posé : liste des scènes rafraîchie et coûts du dialogue relus', () => {
      testedStart([{ choiceId: 'c0', text: 'Saluer' }])
      const refresh = vi.fn()
      // Sans relecture réelle : une requête relancée rendrait l'éditeur après la restauration des mocks.
      const invalidate = vi.spyOn(QueryClient.prototype, 'invalidateQueries').mockResolvedValue(undefined)
      mountGraphEditor({ onDialogueListChanged: refresh })
      invalidate.mockClear()
      act(() => useWriteSlotStore.setState((state) => ({ arrivals: state.arrivals + 1 })))
      expect(refresh).toHaveBeenCalledTimes(1)
      expect(invalidate.mock.calls.map(([filters]) => (filters as { queryKey: unknown[] }).queryKey[0])).toEqual(
        expect.arrayContaining(['dialogue-costs', 'all-dialogues-costs']),
      )
      cleanup()
    })

    it('invité : la demande est retirée sans ouvrir d’emplacement', () => {
      useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest' } as never })
      testedStart([{ choiceId: 'c0', text: 'Saluer' }])
      mountGraphEditor()
      act(() => useGraphViewStore.getState().requestWriteSlot('START'))
      expect(useWriteSlotStore.getState().graphSlot).toBeNull()
      expect(useGraphViewStore.getState().writeSlotRequest).toBeNull()
    })
  })

  it('« Qualités ▾ › Coûts » ouvre le panneau Coûts flottant', () => {
    useAuthStore.setState({ user: { id: 'w', username: 'camille', role: 'writer' } as never, isAuthenticated: true })
    mountGraphEditor(
      {},
      { realToolbar: true, realToolbarOverrides: { showValidationToolsDropdown: true } },
    )
    expect(screen.queryByRole('dialog', { name: 'Breakdown des coûts du dialogue' })).toBeNull()
    fireEvent.click(screen.getByTestId('btn-cost-breakdown'))
    expect(screen.getByRole('dialog', { name: 'Breakdown des coûts du dialogue' })).toBeInTheDocument()
  })

  it.each([
    ['showQualityLlmPanel', 'graph-quality-llm-panel'],
    ['showAiSlopPanel', 'graph-ai-slop-panel'],
  ] as const)('%s rend son panneau flottant', (flag, testId) => {
    mountGraphEditor({}, { toolbar: { [flag]: true } })
    expect(screen.getByTestId(testId)).toBeInTheDocument()
  })

  it('le badge de santé ouvre la validation flottante', () => {
    useGraphStore.setState({
      validationErrors: [{ type: 'x', node_id: 'START', message: 'Réplique vide', severity: 'error' } as never],
    })
    mountGraphEditor({}, { realToolbar: true })
    expect(screen.queryByTestId('graph-validation-panel')).toBeNull()
    fireEvent.click(screen.getByTestId('graph-health-badge'))
    expect(screen.getByTestId('graph-validation-panel')).toBeInTheDocument()
  })

  it('la validation schéma s’ouvre en panneau flottant, avec son verdict', () => {
    mountGraphEditor(
      {},
      {
        toolbar: {
          schemaValidation: {
            isOpen: true,
            isLoading: false,
            isValid: false,
            errors: ['choices trop long'],
            errorCount: 1,
            warnings: [],
            structuredErrors: [],
          },
        },
      },
    )
    const panel = screen.getByTestId('schema-validation-panel')
    expect(within(panel).getByTestId('schema-status-badge')).toHaveTextContent('1 erreur')
  })

  it('« Règles de contexte » : fenêtre dans `body`, hors du volet du graphe, fermée par ×', () => {
    const setShowContextRulesModal = vi.fn()
    mountGraphEditor({}, { toolbar: { showContextRulesModal: true, setShowContextRulesModal } })

    const modal = screen.getByTestId('context-rules-modal')
    expect(modal).toHaveAttribute('role', 'dialog')
    expect(within(modal).getByText('RÈGLES DE CONTEXTE')).toBeInTheDocument()
    expect(within(modal).getByTestId('context-rules-editor')).toBeInTheDocument()
    // Le volet du graphe est masqué hors de la vue Graphe d'une scène.
    expect(screen.getByTestId('graph-editor')).not.toContainElement(modal)
    fireEvent.click(within(modal).getByRole('button', { name: 'Fermer' }))
    expect(setShowContextRulesModal).toHaveBeenCalledWith(false)
  })

  it('une demande d’édition va au champ de la carte (18.5b)', () => {
    window.localStorage.clear()
    useAuthStore.setState({ user: { id: 'w', username: 'marc', role: 'writer' } as never, isAuthenticated: true })
    useGraphStore.setState({
      nodes: [
        {
          id: 'START',
          type: 'dialogueNode',
          position: { x: 0, y: 0 },
          data: { id: 'START', speaker: 'Grish', line: 'Bonjour.', choices: [] },
        },
      ],
    })
    mountGraphEditor()
    act(() => {
      useGraphViewStore.setState({ nodeEditRequest: 'START' })
      useGraphStore.setState({ selectedNodeId: 'START' })
    })
    // La carte de START, au palier « écrire », a servi la demande : son champ a le focus.
    expect(useGraphViewStore.getState().nodeEditRequest).toBeNull()
    // jsdom ne mesure pas les nœuds : React Flow les garde en `visibility: hidden`, sans nom calculé.
    expect(document.querySelector('textarea[aria-label="Réplique de Grish"]')).toHaveFocus()
    act(() => {
      useGraphStore.setState({ selectedNodeId: null })
    })
  })

  it('canvas masqué (vue Script) : la carte ne sert pas la demande, qui reste au bloc (18.5b)', () => {
    useAuthStore.setState({ user: { id: 'w', username: 'marc', role: 'writer' } as never, isAuthenticated: true })
    useGraphViewStore.setState({ zoomTier: 'write' })
    useGraphStore.setState({
      nodes: [
        {
          id: 'START',
          type: 'dialogueNode',
          position: { x: 0, y: 0 },
          data: { id: 'START', speaker: 'Grish', line: 'Bonjour.', choices: [] },
        },
      ],
    })
    mountGraphEditor({ sceneView: 'script' })
    act(() => {
      useGraphViewStore.getState().requestNodeEdit('START')
    })
    expect(screen.getByTestId('graph-canvas').querySelector('textarea[aria-label="Réplique de Grish"]')).toBeNull()
    expect(useGraphViewStore.getState().nodeEditRequest).toBe('START')
  })

  describe('P, « Jouer » et « Preview scénario » ouvrent la vue Jouer (20.24 lot C)', () => {
    const pressP = () => fireEvent.keyDown(window, { key: 'p', code: 'KeyP' })

    it('scène, vue Script : P demande la vue Jouer, invité compris', () => {
      useAuthStore.setState({ user: { id: 'g', username: 'invité', role: 'guest', is_active: true }, isAuthenticated: true })
      useGraphViewStore.setState({ playViewRequests: 0 })
      mountGraphEditor({ sceneView: 'script' })
      pressP()
      expect(useGraphViewStore.getState().playViewRequests).toBe(1)
      expect(screen.queryByTestId('scenario-playthrough-overlay')).toBeNull()
    })

    it('scène, déjà en vue Jouer : P ne fait rien', () => {
      useGraphViewStore.setState({ playViewRequests: 0 })
      mountGraphEditor({ sceneView: 'jouer' })
      pressP()
      expect(useGraphViewStore.getState().playViewRequests).toBe(0)
    })
  })
})
