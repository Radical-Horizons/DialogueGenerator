/** Versions de la scène (story 10.5) : l'origine que portera le prochain enregistrement, et la remise d'une version. */
import { cloneJson } from '../../utils/cloneJson'
import { parseBindingsFromDocument } from '../../utils/dialogueFlagBindings'
import { parseSceneSheet } from '../../utils/sceneSheet'
import { projectStoredDialogue } from '../../utils/storedDialogueProjection'
import { useGraphViewStore } from '../graphViewStore'
import type { GraphState, GraphStore } from '../types/graphState'
import { openDialogueId } from '../utils/dialogueOrigin'
import { isSceneReadOnly } from '../utils/sceneAccess'
import { replaceOpenScene } from '../utils/serverVersion'
import type { OngoingSave } from './ongoingSave'

/** L'état d'avant est gardé par le serveur : la marque a servi, même si l'auteur est parti. */
export function settleVersionMark({ getState, setState }: GraphStore, { documentId, snap }: OngoingSave): void {
  const mark = snap.pendingVersionOrigins[documentId]
  if (!mark || getState().pendingVersionOrigins[documentId] !== mark) return
  const pendingVersionOrigins = { ...getState().pendingVersionOrigins }
  delete pendingVersionOrigins[documentId]
  setState({ pendingVersionOrigins })
}

export function createSceneVersions(
  store: GraphStore,
): Pick<GraphState, 'markVersionOrigin' | 'restoreSceneVersion'> {
  const { getState, setState } = store
  return {
    markVersionOrigin: (origin) => {
      const id = openDialogueId(getState())
      // Une marque pas encore partie vaut toujours : c'est le même état du serveur qui sera remplacé.
      if (!id || getState().canEditDocument === false || getState().pendingVersionOrigins[id]) return
      setState((state) => ({ pendingVersionOrigins: { ...state.pendingVersionOrigins, [id]: { origin } } }))
    },

    restoreSceneVersion: (version) => {
      const state = getState()
      if (!openDialogueId(state) || !state.document || isSceneReadOnly(state)) return null
      const document = cloneJson(version.document)
      const projected = projectStoredDialogue(document, cloneJson(version.layout ?? {}), state.layoutSpacingMode)
      getState().endFieldEditBurst()
      getState()._pushUndoSnapshot({ withHeader: true })
      const step = getState().undoStack.at(-1) ?? null
      useGraphViewStore.getState().setDragPositions(null)
      replaceOpenScene(store, { ...projected, document }, {
        scene: parseSceneSheet(cloneJson(version.scene)),
        sceneDirty: true,
        titleDirty: true,
        dialogueFlagBindings: parseBindingsFromDocument(document),
        flagsDirty: true,
        documentFieldErrors: [],
        highlightedNodeIds: [],
        highlightedCycleNodes: [],
      })
      getState().normalizeEdgeColors({ skipMarkDirty: true })
      getState().markVersionOrigin('restore')
      getState().markDirty()
      return step
    },
  }
}
