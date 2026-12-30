import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useBatchOperations } from '../hooks/useBatchOperations'
import { useGraphStore } from '../store/graphStore'
import { openScene } from '../testFixtures/openScene'
import { toastManager, UNDO_TOAST_MS } from '../store/toastStore'

const toastMock = vi.fn()

describe('useBatchOperations', () => {
  beforeEach(() => {
    toastMock.mockReset()
    useGraphStore.getState().resetGraph()
    openScene({
      nodes: [
        {
          id: 'n1',
          type: 'dialogueNode',
          position: { x: 0, y: 0 },
          data: { id: 'n1', line: 'Hello' },
        },
        {
          id: 'n2',
          type: 'dialogueNode',
          position: { x: 100, y: 0 },
          data: { id: 'n2', line: 'World' },
        },
      ],
      edges: [],
      selectedNodeId: 'n1',
      selectedNodeIds: ['n1', 'n2'],
      isLoading: false,
      isSaving: false,
      hasUnsavedChanges: false,
      validationErrors: [],
    })
  })

  // Story 20.18 lot C : plus de confirmation, une étape d'undo et un toast « Annuler ».
  it('handleBatchDeleteSelection supprime la sélection sans question, en une étape d’undo, et pose le toast', () => {
    toastManager.clear()
    useGraphStore.setState({ undoStack: [], redoStack: [] })
    const { result } = renderHook(() => useBatchOperations(toastMock))

    act(() => {
      result.current.handleBatchDeleteSelection()
    })

    expect(useGraphStore.getState().nodes).toHaveLength(0)
    expect(useGraphStore.getState().selectedNodeIds).toEqual([])
    expect(useGraphStore.getState().undoStack).toHaveLength(1)
    expect(toastManager.getToasts().at(-1)).toMatchObject({ message: '2 répliques supprimées', duration: UNDO_TOAST_MS })
    expect(toastMock).not.toHaveBeenCalled()

    act(() => toastManager.getToasts().at(-1)!.actions![0].action())
    expect(useGraphStore.getState().nodes.map((n) => n.id)).toEqual(['n1', 'n2'])
  })

  it('handleBatchDeleteSelection does nothing when only one node selected', () => {
    useGraphStore.setState({ selectedNodeIds: ['n1'] })
    const { result } = renderHook(() => useBatchOperations(toastMock))

    act(() => {
      result.current.handleBatchDeleteSelection()
    })

    expect(useGraphStore.getState().nodes).toHaveLength(2)
  })

  it('handleBatchDeleteSelection on partial failure says how many were already gone and keeps failed ids in selection', () => {
    const batchDeleteNodesMock = vi.fn().mockReturnValue({
      deleted: ['n1'],
      failed: [
        { id: 'n2', reason: 'nœud introuvable' },
      ],
    })
    useGraphStore.setState({ batchDeleteNodes: batchDeleteNodesMock })

    const { result } = renderHook(() => useBatchOperations(toastMock))

    act(() => {
      result.current.handleBatchDeleteSelection()
    })

    expect(batchDeleteNodesMock).toHaveBeenCalledWith(['n1', 'n2'])
    expect(toastMock).toHaveBeenCalledWith(
      "1 réplique supprimée ; 1 n'était plus dans la scène.",
      'warning',
      5000
    )
    expect(useGraphStore.getState().selectedNodeIds).toEqual(['n2'])
  })

  it('handleBatchTagSelection applies given tag to all selected nodes', () => {
    const { result } = renderHook(() => useBatchOperations(toastMock))

    act(() => {
      result.current.handleBatchTagSelection('À réviser')
    })

    const nodes = useGraphStore.getState().nodes
    const n1 = nodes.find((n) => n.id === 'n1')
    const n2 = nodes.find((n) => n.id === 'n2')
    expect((n1?.data as Record<string, unknown>).tag).toBe('À réviser')
    expect((n2?.data as Record<string, unknown>).tag).toBe('À réviser')
    expect(toastMock).toHaveBeenCalledWith('Étiquette « À réviser » ajoutée à 2 répliques', 'success', 3000)
  })

  it('handleBatchValidateSelection shows success toast when no issues on selected nodes', async () => {
    const validateGraphMock = vi.fn().mockResolvedValue(undefined)
    useGraphStore.setState({ validateGraph: validateGraphMock, validationErrors: [] })

    const { result } = renderHook(() => useBatchOperations(toastMock))

    await act(async () => {
      await result.current.handleBatchValidateSelection()
    })

    expect(validateGraphMock).toHaveBeenCalled()
    expect(toastMock).toHaveBeenCalledWith('Validation de 2 répliques : aucun problème', 'success', 3000)
  })

  it('handleBatchValidateSelection shows warning toast when selected nodes have issues', async () => {
    const validateGraphMock = vi.fn().mockImplementation(async () => {
      useGraphStore.setState({
        validationErrors: [
          { node_id: 'n1', severity: 'warning', message: 'Empty', type: 'missing_dialogue_text' },
        ],
      })
    })
    useGraphStore.setState({ validateGraph: validateGraphMock })

    const { result } = renderHook(() => useBatchOperations(toastMock))

    await act(async () => {
      await result.current.handleBatchValidateSelection()
    })

    expect(toastMock).toHaveBeenCalledWith(
      'Validation de 2 répliques : 1 signalement',
      'warning',
      3000
    )
  })

  it('handleBatchTagSelection avec un tag déjà posé ne crée pas d’étape d’undo et garde le redo', () => {
    const { result } = renderHook(() => useBatchOperations(toastMock))
    act(() => result.current.handleBatchTagSelection('À réviser'))
    useGraphStore.getState().clearUndoHistory()
    useGraphStore.getState().addNode({
      id: 'n3',
      type: 'dialogueNode',
      position: { x: 0, y: 100 },
      data: { id: 'n3', line: 'Extra' },
    })
    useGraphStore.getState().undo()
    useGraphStore.setState({ hasUnsavedChanges: false })

    act(() => result.current.handleBatchTagSelection('À réviser'))

    expect(toastMock).toHaveBeenLastCalledWith('Étiquette « À réviser » déjà posée sur la sélection', 'info', 3000)
    const state = useGraphStore.getState()
    expect(state.undoStack).toHaveLength(0)
    expect(state.redoStack).toHaveLength(1)
    expect(state.hasUnsavedChanges).toBe(false)
  })
})
