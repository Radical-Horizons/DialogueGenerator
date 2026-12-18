/**
 * Story 20.5, lot A — le graphe monté dans l'enveloppe d'une scène : ni bibliothèque de
 * dialogues ni fiche interne (l'enveloppe porte les siennes), et la relecture de la liste
 * après une écriture est renvoyée au classeur. Depuis 20.9 lot C, la scène n'a plus d'inspecteur
 * par défaut (`ui.legacyInspector = '1'` le remonte) : ses outils s'ouvrent en panneaux flottants.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import * as dialogueLoader from '../hooks/useDialogueLoader'
import * as graphToolbar from '../hooks/useGraphToolbar'
import * as batchOps from '../hooks/useBatchOperations'
import * as narrowHook from '../hooks/useNarrowInlineSize'
import { GraphEditor } from '../components/graph/GraphEditor'
import { makeMockGraphToolbar } from '../testFixtures/graphToolbar'
import { useGraphStore } from '../store/graphStore'
import { toTextCardsWorkingLayout } from '../utils/syncDocLayout'
import { useGraphViewStore } from '../store/graphViewStore'
import { useAuthStore } from '../store/authStore'
import { LEGACY_INSPECTOR_OPENS_STORAGE_KEY, useUiLayoutStore } from '../store/uiLayoutStore'
import { useWriteSlotStore } from '../store/writeSlotStore'
import { toastManager } from '../components/shared/Toast'
import { mockViewportWidth } from '../test/mockViewportWidth'

vi.mock('../components/unityDialogues/UnityDialogueList', () => ({
  UnityDialogueList: () => <div data-testid="unity-dialogue-list" />,
}))
vi.mock('../components/scene/SceneSheetBar', () => ({
  SceneSheetBar: () => <section data-testid="scene-sheet" />,
}))
vi.mock('../components/usage/DialogueCostBreakdown', () => ({
  DialogueCostBreakdown: () => <div data-testid="dialogue-cost-breakdown" />,
}))

const realUseGraphToolbar = graphToolbar.useGraphToolbar

function LocationProbe() {
  const location = useLocation()
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>
}

function mountGraphEditor(
  props: Parameters<typeof GraphEditor>[0],
  {
    realToolbar = false,
    realToolbarOverrides = { showAutoLayoutDropdown: true },
    toolbar,
    loader,
    router = false,
  }: {
    loader?: Partial<ReturnType<typeof dialogueLoader.useDialogueLoader>>
    router?: boolean
    realToolbar?: boolean
    realToolbarOverrides?: Parameters<typeof makeMockGraphToolbar>[0]
    toolbar?: Parameters<typeof makeMockGraphToolbar>[0]
  } = {},
) {
  const dialogueListRef: { current: { refresh: () => void } | null } = { current: null }
  vi.spyOn(dialogueLoader, 'useDialogueLoader').mockReturnValue({
    selectedDialogue: null,
    setSelectedDialogue: () => {},
    isLoadingDialogue: false,
    activeDialogueFilename: 'forgeron.json',
    activeDialogueTitle: 'Forgeron',
    hasActiveDialogue: true,
    handleSave: async () => {},
    dialogueListRef,
    ...loader,
  } as unknown as ReturnType<typeof dialogueLoader.useDialogueLoader>)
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
    selectedNodeIdsToDelete: null,
    handleBatchDeleteSelection: () => {},
    handleConfirmBatchDelete: () => {},
    handleCancelBatchDelete: () => {},
    handleBatchTagSelection: () => {},
    handleBatchValidateSelection: async () => {},
    showValidationReportForSelection: false,
    setShowValidationReportForSelection: () => {},
  })
  vi.spyOn(narrowHook, 'useNarrowInlineSize').mockReturnValue({ ref: () => {}, isNarrow: false })

  const editor = (
    <QueryClientProvider client={new QueryClient()}>
      <GraphEditor {...props} />
    </QueryClientProvider>
  )
  render(
    router ? (
      <MemoryRouter initialEntries={['/']}>
        <LocationProbe />
        <Routes>
          <Route path="/" element={editor} />
          <Route path="/scene" element={<div data-testid="scene-route" />} />
        </Routes>
      </MemoryRouter>
    ) : (
      editor
    ),
  )
  return dialogueListRef
}

describe('GraphEditor — mode scène (20.5)', () => {
  beforeEach(() => {
    useUiLayoutStore.getState().setLegacyInspector(false)
    useUiLayoutStore.getState().setInspectorTab('node')
    window.localStorage.clear()
    useGraphViewStore.setState({ nodeEditRequest: null })
    useGraphStore.getState().resetGraph()
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    useAuthStore.setState({ user: null, isAuthenticated: false })
  })

  it('témoin : intégré, bibliothèque et fiche sont rendues', () => {
    mountGraphEditor({ mode: 'embedded' })
    expect(screen.getByTestId('unity-dialogue-list')).toBeInTheDocument()
    expect(screen.getAllByTestId('scene-sheet')).toHaveLength(1)
  })

  it('chargement en scène : « CHARGEMENT · n RÉPLIQUES » et filets, pas « Chargement du graphe... » (20.10)', () => {
    mountGraphEditor(
      { mode: 'scene', sceneReplyCount: 19 },
      { loader: { isLoadingDialogue: true, hasActiveDialogue: false } },
    )
    expect(within(screen.getByTestId('scene-loading')).getByRole('status')).toHaveTextContent('CHARGEMENT · 19 RÉPLIQUES')
    expect(screen.queryByText(/Chargement du graphe/)).toBeNull()
    expect(screen.queryByTestId('graph-empty-state')).toBeNull()
  })

  it('chargement hors scène : « Chargement du graphe... » inchangé', () => {
    mountGraphEditor({ mode: 'embedded' }, { loader: { isLoadingDialogue: true } })
    expect(screen.getByText(/Chargement du graphe/)).toBeInTheDocument()
    expect(screen.queryByTestId('scene-loading')).toBeNull()
  })

  it('scène : ni bibliothèque ni fiche interne ; la relecture de liste relit le classeur', () => {
    const onDialogueListChanged = vi.fn()
    const slot = document.createElement('div')
    document.body.appendChild(slot)
    const dialogueListRef = mountGraphEditor({
      mode: 'scene',
      sceneViewBarSlot: slot,
      onDialogueListChanged,
    })

    expect(screen.queryByTestId('unity-dialogue-list')).toBeNull()
    expect(screen.queryByTestId('scene-sheet')).toBeNull()

    expect(dialogueListRef.current).not.toBeNull()
    dialogueListRef.current?.refresh()
    expect(onDialogueListChanged).toHaveBeenCalledTimes(1)
    slot.remove()
  })

  it('journal retrouvé pour le dialogue ouvert : le bandeau de reprise est monté sur le graphe (20.28)', () => {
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
    })
    mountGraphEditor({ mode: 'scene' })
    expect(screen.getByTestId('graph-canvas')).toContainElement(
      screen.getByTestId('journal-recovery-banner'),
    )
  })

  it('cartes de texte en scène seulement (20.7) : posé au montage, retiré au démontage', () => {
    mountGraphEditor({ mode: 'scene' })
    expect(useUiLayoutStore.getState().textCards).toBe(true)
    cleanup()
    expect(useUiLayoutStore.getState().textCards).toBe(false)

    mountGraphEditor({ mode: 'embedded' })
    expect(useUiLayoutStore.getState().textCards).toBe(false)
  })

  it.each([
    ['LR', 'De gauche à droite'],
    ['TB', "De haut en bas (ordre d'avant)"],
  ] as const)('« Disposer ▾ » en scène : deux options, direction enregistrée %s choisie', (direction, label) => {
    useGraphStore.setState({
      layout: toTextCardsWorkingLayout({ nodes: {}, nodesLR: {}, nodesLRDirection: direction }),
    })
    mountGraphEditor({ mode: 'scene' }, { realToolbar: true })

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
      mountGraphEditor({ mode: 'scene' })
      act(() => useGraphViewStore.getState().requestWriteSlot('START'))
      expect(useWriteSlotStore.getState().graphSlot).toMatchObject({
        dialogueId: 'forgeron',
        target: { parentNodeId: 'START', choiceIndex: 1, outcome: null },
      })
      expect(useGraphViewStore.getState().writeSlotRequest).toBeNull()
    })

    it('réponse testée sans issue écrite : « 4 ISSUES », emplacement de groupe', () => {
      testedStart([{ choiceId: 'c0', text: 'Forcer', test: 'Force:12' }])
      mountGraphEditor({ mode: 'scene' })
      act(() => useGraphViewStore.getState().requestWriteSlot('START'))
      expect(useWriteSlotStore.getState().graphSlot?.target).toMatchObject({ choiceIndex: 0, outcome: null })
    })

    it('téléphone (20.18 lot A) : ni emplacement de carte ni bascule vers le graphe en lecture, toast « rien à écrire »', () => {
      const viewport = mockViewportWidth(375)
      try {
        const show = vi.spyOn(toastManager, 'show')
        testedStart([{ choiceId: 'c1', text: 'Saluer' }])
        mountGraphEditor({ mode: 'scene' })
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
      mountGraphEditor({ mode: 'scene' })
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
      mountGraphEditor({ mode: 'scene' })
      act(() => useGraphViewStore.getState().requestWriteSlot('START', 0))
      expect(useWriteSlotStore.getState().graphSlot).toBeNull()
      expect(show.mock.calls.map(([message]) => message)).toContain('Rien à écrire sur cette réplique')
    })

    it('résultat posé : liste des scènes rafraîchie et coûts du dialogue relus', () => {
      testedStart([{ choiceId: 'c0', text: 'Saluer' }])
      const refresh = vi.fn()
      // Sans relecture réelle : une requête relancée rendrait l'éditeur après la restauration des mocks.
      const invalidate = vi.spyOn(QueryClient.prototype, 'invalidateQueries').mockResolvedValue(undefined)
      mountGraphEditor({ mode: 'scene', onDialogueListChanged: refresh })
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
      mountGraphEditor({ mode: 'scene' })
      act(() => useGraphViewStore.getState().requestWriteSlot('START'))
      expect(useWriteSlotStore.getState().graphSlot).toBeNull()
      expect(useGraphViewStore.getState().writeSlotRequest).toBeNull()
    })

    it('section Graphe de `/` : la demande mène à la vue Graphe de la scène, emplacement en attente', () => {
      testedStart([{ choiceId: 'c0', text: 'Forcer', test: 'Force:12' }])
      mountGraphEditor({}, { router: true })
      act(() => useGraphViewStore.getState().requestWriteSlot('START', 0, 'failure'))
      expect(screen.getByTestId('location')).toHaveTextContent('/scene?scene=forgeron&vue=graphe')
      expect(useWriteSlotStore.getState().pendingSlot).toEqual({
        filename: 'forgeron.json',
        nodeId: 'START',
        choiceIndex: 0,
        outcome: 'failure',
      })
    })

    it('demande en attente servie quand la scène a chargé ce dialogue', () => {
      testedStart([{ choiceId: 'c0', text: 'Saluer' }])
      useWriteSlotStore.getState().requestPendingSlot({ filename: 'forgeron.json', nodeId: 'START' })
      mountGraphEditor({ mode: 'scene' })
      expect(useWriteSlotStore.getState().pendingSlot).toBeNull()
      expect(useWriteSlotStore.getState().graphSlot?.target).toMatchObject({ parentNodeId: 'START', choiceIndex: 0 })
    })

    it('demande en attente d’un autre dialogue : gardée', () => {
      testedStart([{ choiceId: 'c0', text: 'Saluer' }])
      useWriteSlotStore.getState().requestPendingSlot({ filename: 'autre.json', nodeId: 'START' })
      mountGraphEditor({ mode: 'scene' })
      expect(useWriteSlotStore.getState().pendingSlot).not.toBeNull()
      expect(useWriteSlotStore.getState().graphSlot).toBeNull()
    })
  })

  it.each([
    ['scene', true],
    ['embedded', false],
  ] as const)('problèmes d’une barre de test, mode %s : comptés sur la carte sélectionnée = %s', (mode, counted) => {
    useUiLayoutStore.getState().setLegacyInspector(true)
    const issue = (severity: string, node_id: string) => ({ type: 'x', node_id, message: 'x', severity }) as never
    useGraphStore.setState({
      nodes: [
        {
          id: 'START',
          type: 'dialogueNode',
          position: { x: 0, y: 0 },
          data: { id: 'START', line: 's', choices: [{ choiceId: 'c0', text: 'Forcer', test: 'Force:12' }] },
        },
      ],
      selectedNodeId: 'START',
      selectedNodeIds: ['START'],
      validationErrors: [issue('error', 'test-node-START-choice-0'), issue('warning', 'test:c0')],
    })
    mountGraphEditor({ mode })
    expect(/1 erreur · 1 avertissement/.test(screen.getByTestId('graph-inspector').textContent ?? '')).toBe(counted)
  })

  it('drapeau faux (défaut, 20.9 lot C) : scène sans inspecteur', () => {
    mountGraphEditor({ mode: 'scene' })
    expect(useUiLayoutStore.getState().legacyInspector).toBe(false)
    expect(screen.queryByTestId('graph-inspector')).toBeNull()
  })

  it("`ui.legacyInspector = '1'` : inspecteur monté dans la scène", () => {
    useUiLayoutStore.getState().setLegacyInspector(true)
    expect(window.localStorage.getItem('ui.legacyInspector')).toBe('1')
    mountGraphEditor({ mode: 'scene' })
    expect(screen.getByTestId('graph-inspector')).toBeInTheDocument()
  })

  it('drapeau faux : le graphe hors scène garde son inspecteur', () => {
    mountGraphEditor({ mode: 'embedded' })
    expect(screen.getByTestId('graph-inspector')).toBeInTheDocument()
  })

  it('scène sans inspecteur : « Qualités ▾ › Coûts » ouvre le panneau Coûts flottant', () => {
    mountGraphEditor(
      { mode: 'scene' },
      { realToolbar: true, realToolbarOverrides: { showValidationToolsDropdown: true } },
    )
    expect(screen.queryByRole('dialog', { name: 'Breakdown des coûts du dialogue' })).toBeNull()
    fireEvent.click(screen.getByTestId('btn-cost-breakdown'))
    expect(screen.getByRole('dialog', { name: 'Breakdown des coûts du dialogue' })).toBeInTheDocument()
    expect(screen.queryByTestId('graph-inspector')).toBeNull()
  })

  it.each([
    ['showQualityLlmPanel', 'graph-quality-llm-panel'],
    ['showAiSlopPanel', 'graph-ai-slop-panel'],
  ] as const)('scène sans inspecteur : %s rend son panneau flottant', (flag, testId) => {
    mountGraphEditor({ mode: 'scene' }, { toolbar: { [flag]: true } })
    expect(screen.getByTestId(testId)).toBeInTheDocument()
  })

  it('scène sans inspecteur : le badge de santé ouvre la validation flottante', () => {
    useGraphStore.setState({
      validationErrors: [{ type: 'x', node_id: 'START', message: 'Réplique vide', severity: 'error' } as never],
    })
    mountGraphEditor({ mode: 'scene' }, { realToolbar: true })
    expect(screen.queryByTestId('graph-validation-panel')).toBeNull()
    fireEvent.click(screen.getByTestId('graph-health-badge'))
    expect(screen.getByTestId('graph-validation-panel')).toBeInTheDocument()
    expect(screen.queryByTestId('graph-inspector')).toBeNull()
  })

  it('scène sans inspecteur : la validation schéma s’ouvre en panneau flottant', () => {
    mountGraphEditor({ mode: 'scene' }, { toolbar: { showSchemaValidationPanel: true } })
    expect(screen.getByTestId('schema-validation-panel')).toBeInTheDocument()
    expect(screen.queryByTestId('graph-inspector')).toBeNull()
  })

  it("compteur : chaque passage en édition de nœud incrémente `ui.legacyInspectorOpens`", () => {
    window.localStorage.clear()
    useUiLayoutStore.getState().setLegacyInspector(true)
    useGraphStore.getState().resetGraph()
    const node = (id: string) => ({
      id,
      type: 'dialogueNode',
      position: { x: 0, y: 0 },
      data: { id, speaker: 'Grish', line: 'Bonjour.', choices: [{ text: 'Oui.' }] },
    })
    useGraphStore.setState({ nodes: [node('START'), node('node-2')] })
    mountGraphEditor({ mode: 'scene' })
    const openEditor = () =>
      fireEvent.click(within(screen.getByTestId('graph-inspector')).getAllByRole('button', { name: 'éditer' })[0])
    act(() => useGraphStore.setState({ selectedNodeId: 'START' }))
    openEditor()
    const stored = JSON.parse(window.localStorage.getItem(LEGACY_INSPECTOR_OPENS_STORAGE_KEY) ?? 'null')
    expect(stored?.count).toBe(1)
    expect(typeof stored?.lastOpenedAt).toBe('string')
    act(() => useGraphStore.setState({ selectedNodeId: 'node-2' }))
    openEditor()
    expect(JSON.parse(window.localStorage.getItem(LEGACY_INSPECTOR_OPENS_STORAGE_KEY) ?? 'null')?.count).toBe(2)
    act(() => {
      useGraphStore.setState({ selectedNodeId: null })
    })
  })

  it('scène : une demande d’édition va au champ de la carte, pas au formulaire de l’inspecteur (18.5b)', () => {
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
    mountGraphEditor({ mode: 'scene' })
    act(() => {
      useGraphViewStore.setState({ nodeEditRequest: 'START' })
      useGraphStore.setState({ selectedNodeId: 'START' })
    })
    expect(screen.queryByTestId('graph-inspector-node-editor')).toBeNull()
    // La carte de START, au palier « écrire », a servi la demande : son champ a le focus.
    expect(useGraphViewStore.getState().nodeEditRequest).toBeNull()
    // jsdom ne mesure pas les nœuds : React Flow les garde en `visibility: hidden`, sans nom calculé.
    expect(document.querySelector('textarea[aria-label="Réplique de Grish"]')).toHaveFocus()
    expect(window.localStorage.getItem(LEGACY_INSPECTOR_OPENS_STORAGE_KEY)).toBeNull()
    act(() => {
      useGraphStore.setState({ selectedNodeId: null })
    })
  })

  it('scène, canvas masqué (vue Script) : la carte ne sert pas la demande, qui reste au bloc (18.5b)', () => {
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
    mountGraphEditor({ mode: 'scene', sceneView: 'script' })
    act(() => {
      useGraphViewStore.getState().requestNodeEdit('START')
    })
    expect(screen.getByTestId('graph-canvas').querySelector('textarea[aria-label="Réplique de Grish"]')).toBeNull()
    expect(useGraphViewStore.getState().nodeEditRequest).toBe('START')
  })

  it("scène, `ui.legacyInspector = '1'` : une demande d’édition sur un nœud de test ouvre le formulaire (pas de champ in situ)", () => {
    useUiLayoutStore.getState().setLegacyInspector(true)
    useGraphStore.setState({
      nodes: [
        {
          id: 'test-node-START-choice-0',
          type: 'testNode',
          position: { x: 0, y: 0 },
          data: { id: 'test-node-START-choice-0', line: '', test: 'Force+Rhétorique:8' },
        },
      ],
    })
    mountGraphEditor({ mode: 'scene' })
    act(() => {
      useGraphViewStore.setState({ nodeEditRequest: 'test-node-START-choice-0' })
      useGraphStore.setState({ selectedNodeId: 'test-node-START-choice-0' })
    })
    expect(screen.getByTestId('graph-inspector-node-editor')).toBeInTheDocument()
    expect(useGraphViewStore.getState().nodeEditRequest).toBeNull()
    act(() => {
      useGraphStore.setState({ selectedNodeId: null })
    })
  })

  it('scène sans inspecteur : la demande d’édition d’un nœud de test est retirée sans rien ouvrir', () => {
    useGraphStore.setState({
      nodes: [
        {
          id: 'test-node-START-choice-0',
          type: 'testNode',
          position: { x: 0, y: 0 },
          data: { id: 'test-node-START-choice-0', line: '', test: 'Force+Rhétorique:8' },
        },
      ],
    })
    mountGraphEditor({ mode: 'scene' })
    act(() => {
      useGraphViewStore.setState({ nodeEditRequest: 'test-node-START-choice-0' })
      useGraphStore.setState({ selectedNodeId: 'test-node-START-choice-0' })
    })
    expect(useGraphViewStore.getState().nodeEditRequest).toBeNull()
    expect(screen.queryByTestId('graph-inspector')).toBeNull()
    expect(screen.queryByTestId('graph-inspector-node-editor')).toBeNull()
    expect(window.localStorage.getItem(LEGACY_INSPECTOR_OPENS_STORAGE_KEY)).toBeNull()
    act(() => {
      useGraphStore.setState({ selectedNodeId: null })
    })
  })

  it('hors scène : la demande d’édition ouvre toujours le formulaire', () => {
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
    mountGraphEditor({ mode: 'embedded' })
    act(() => {
      useGraphViewStore.setState({ nodeEditRequest: 'START' })
      useGraphStore.setState({ selectedNodeId: 'START' })
    })
    expect(screen.getByTestId('graph-inspector-node-editor')).toBeInTheDocument()
    expect(useGraphViewStore.getState().nodeEditRequest).toBeNull()
    act(() => {
      useGraphStore.setState({ selectedNodeId: null })
    })
  })

  it('drapeau faux : une demande d’édition dans la scène ne compte pas (inspecteur absent)', () => {
    mountGraphEditor({ mode: 'scene' })
    act(() => {
      useGraphViewStore.setState({ nodeEditRequest: 'START' })
      useGraphStore.setState({ selectedNodeId: 'START' })
    })
    expect(window.localStorage.getItem(LEGACY_INSPECTOR_OPENS_STORAGE_KEY)).toBeNull()
    act(() => {
      useGraphStore.setState({ selectedNodeId: null })
    })
  })

  describe('P, « Jouer » et « Preview scénario » ouvrent la vue Jouer (20.24 lot C)', () => {
    const pressP = () => fireEvent.keyDown(window, { key: 'p', code: 'KeyP' })

    it('scène, vue Script : P demande la vue Jouer, invité compris', () => {
      useAuthStore.setState({ user: { id: 'g', username: 'invité', role: 'guest', is_active: true }, isAuthenticated: true })
      useGraphViewStore.setState({ playViewRequests: 0 })
      mountGraphEditor({ mode: 'scene', sceneView: 'script' })
      pressP()
      expect(useGraphViewStore.getState().playViewRequests).toBe(1)
      expect(screen.queryByTestId('scenario-playthrough-overlay')).toBeNull()
    })

    it('scène, déjà en vue Jouer : P ne fait rien', () => {
      useGraphViewStore.setState({ playViewRequests: 0 })
      mountGraphEditor({ mode: 'scene', sceneView: 'jouer' })
      pressP()
      expect(useGraphViewStore.getState().playViewRequests).toBe(0)
    })

    it('section Graphe de `/` : P mène à `/scene?scene=…&vue=jouer`', () => {
      mountGraphEditor({ mode: 'embedded' }, { router: true })
      pressP()
      expect(screen.getByTestId('location')).toHaveTextContent('/scene?scene=forgeron&vue=jouer')
    })
  })
})
