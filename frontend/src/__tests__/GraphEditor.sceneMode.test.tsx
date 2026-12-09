/**
 * Story 20.5, lot A — le graphe monté dans l'enveloppe d'une scène : ni bibliothèque de
 * dialogues ni fiche interne (l'enveloppe porte les siennes), et la relecture de la liste
 * après une écriture est renvoyée au classeur.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import * as dialogueLoader from '../hooks/useDialogueLoader'
import * as graphToolbar from '../hooks/useGraphToolbar'
import * as batchOps from '../hooks/useBatchOperations'
import * as narrowHook from '../hooks/useNarrowInlineSize'
import { GraphEditor } from '../components/graph/GraphEditor'
import { makeMockGraphToolbar } from '../testFixtures/graphToolbar'
import { useGraphStore } from '../store/graphStore'
import { toTextCardsWorkingLayout } from '../utils/syncDocLayout'
import { useGraphViewStore } from '../store/graphViewStore'
import { LEGACY_INSPECTOR_OPENS_STORAGE_KEY, useUiLayoutStore } from '../store/uiLayoutStore'

vi.mock('../components/unityDialogues/UnityDialogueList', () => ({
  UnityDialogueList: () => <div data-testid="unity-dialogue-list" />,
}))
vi.mock('../components/scene/SceneSheetBar', () => ({
  SceneSheetBar: () => <section data-testid="scene-sheet" />,
}))

const realUseGraphToolbar = graphToolbar.useGraphToolbar

function mountGraphEditor(
  props: Parameters<typeof GraphEditor>[0],
  { realToolbar = false }: { realToolbar?: boolean } = {},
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
  } as unknown as ReturnType<typeof dialogueLoader.useDialogueLoader>)
  if (realToolbar) {
    // Vrai hook (direction suivie), menu « Disposer ▾ » ouvert.
    vi.spyOn(graphToolbar, 'useGraphToolbar').mockImplementation((...args) => ({
      ...realUseGraphToolbar(...args),
      showAutoLayoutDropdown: true,
    }))
  } else {
    vi.spyOn(graphToolbar, 'useGraphToolbar').mockReturnValue(makeMockGraphToolbar())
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

  render(
    <QueryClientProvider client={new QueryClient()}>
      <GraphEditor {...props} />
    </QueryClientProvider>,
  )
  return dialogueListRef
}

describe('GraphEditor — mode scène (20.5)', () => {
  beforeEach(() => {
    useUiLayoutStore.getState().setLegacyInspector(true)
    window.localStorage.clear()
    useGraphViewStore.setState({ nodeEditRequest: null })
    useGraphStore.getState().resetGraph()
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('témoin : intégré, bibliothèque et fiche sont rendues', () => {
    mountGraphEditor({ mode: 'embedded' })
    expect(screen.getByTestId('unity-dialogue-list')).toBeInTheDocument()
    expect(screen.getAllByTestId('scene-sheet')).toHaveLength(1)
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

    mountGraphEditor({ mode: 'standalone' })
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

  it('drapeau legacyInspector vrai (défaut) : inspecteur monté dans la scène', () => {
    mountGraphEditor({ mode: 'scene' })
    expect(screen.getByTestId('graph-inspector')).toBeInTheDocument()
  })

  it('drapeau faux : scène sans inspecteur, hors scène inchangé (lot D)', () => {
    useUiLayoutStore.getState().setLegacyInspector(false)
    mountGraphEditor({ mode: 'scene' })
    expect(screen.queryByTestId('graph-inspector')).toBeNull()
  })

  it('drapeau faux : le graphe hors scène garde son inspecteur', () => {
    useUiLayoutStore.getState().setLegacyInspector(false)
    mountGraphEditor({ mode: 'standalone' })
    expect(screen.getByTestId('graph-inspector')).toBeInTheDocument()
  })

  it("compteur : chaque passage en édition de nœud incrémente `ui.legacyInspectorOpens`", () => {
    window.localStorage.clear()
    useGraphStore.getState().resetGraph()
    mountGraphEditor({ mode: 'scene' })
    act(() => {
      useGraphViewStore.setState({ nodeEditRequest: 'START' })
      useGraphStore.setState({ selectedNodeId: 'START' })
    })
    const stored = JSON.parse(window.localStorage.getItem(LEGACY_INSPECTOR_OPENS_STORAGE_KEY) ?? 'null')
    expect(stored?.count).toBe(1)
    expect(typeof stored?.lastOpenedAt).toBe('string')
    act(() => {
      useGraphViewStore.setState({ nodeEditRequest: 'node-2' })
      useGraphStore.setState({ selectedNodeId: 'node-2' })
    })
    expect(JSON.parse(window.localStorage.getItem(LEGACY_INSPECTOR_OPENS_STORAGE_KEY) ?? 'null')?.count).toBe(2)
    act(() => {
      useGraphStore.setState({ selectedNodeId: null })
    })
  })

  it('drapeau faux : une demande d’édition dans la scène ne compte pas (inspecteur absent)', () => {
    useUiLayoutStore.getState().setLegacyInspector(false)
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
})
