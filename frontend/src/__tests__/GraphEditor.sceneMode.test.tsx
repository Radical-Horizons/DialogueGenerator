/**
 * Story 20.5, lot A — le graphe monté dans l'enveloppe d'une scène : ni bibliothèque de
 * dialogues ni fiche interne (l'enveloppe porte les siennes), et la relecture de la liste
 * après une écriture est renvoyée au classeur.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import * as dialogueLoader from '../hooks/useDialogueLoader'
import * as graphToolbar from '../hooks/useGraphToolbar'
import * as batchOps from '../hooks/useBatchOperations'
import * as narrowHook from '../hooks/useNarrowInlineSize'
import { GraphEditor } from '../components/graph/GraphEditor'
import { makeMockGraphToolbar } from '../testFixtures/graphToolbar'

vi.mock('../components/unityDialogues/UnityDialogueList', () => ({
  UnityDialogueList: () => <div data-testid="unity-dialogue-list" />,
}))
vi.mock('../components/scene/SceneSheetBar', () => ({
  SceneSheetBar: () => <section data-testid="scene-sheet" />,
}))

function mountGraphEditor(props: Parameters<typeof GraphEditor>[0]) {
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
  vi.spyOn(graphToolbar, 'useGraphToolbar').mockReturnValue(makeMockGraphToolbar())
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
  afterEach(() => {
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
})
