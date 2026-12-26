/**
 * Fait tomber une demande d'édition restée sans champ (carte hors écran, réponse retirée) dès que
 * l'auteur passe à autre chose : clic, molette, autre scène, autre carte sélectionnée au clavier.
 * Sans cela, le champ s'ouvrait et prenait le focus quand la carte revenait à l'écran, parfois bien
 * plus tard. La frappe seule ne la fait pas tomber : on tape souvent avant que le champ soit monté.
 */
import { useEffect } from 'react'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'

const requestedNodeId = () => {
  const { nodeEditRequest, choiceEditRequest } = useGraphViewStore.getState()
  return nodeEditRequest ?? choiceEditRequest?.nodeId ?? null
}

function dropEditRequest(): void {
  if (requestedNodeId() === null) return
  useGraphViewStore.getState().clearNodeEditRequest()
  useGraphViewStore.getState().clearChoiceEditRequest()
}

export function useDropStaleEditRequest(): void {
  useEffect(() => {
    // Le clic qui pose une demande remonte au canvas, qui change la sélection après elle (vide un
    // instant, ou carte d'où part la suite) : la sélection ne compte qu'une fois une touche enfoncée
    // depuis la demande. À la souris, `pointerdown` suffit.
    let keyPressedSince = false
    const noteKey = () => {
      keyPressedSince = true
    }
    const unsubscribeRequest = useGraphViewStore.subscribe((state, previous) => {
      const requested =
        state.nodeEditRequest !== previous.nodeEditRequest || state.choiceEditRequest !== previous.choiceEditRequest
      if (requested) keyPressedSince = false
    })
    const unsubscribeGraph = useGraphStore.subscribe((state, previous) => {
      const sceneChanged = state.documentId !== previous.documentId
      const selectionLeft =
        keyPressedSince &&
        state.selectedNodeId !== previous.selectedNodeId &&
        state.selectedNodeId !== requestedNodeId()
      if (sceneChanged || selectionLeft) dropEditRequest()
    })
    window.addEventListener('keydown', noteKey, true)
    // En capture : le geste qui pose une demande (un clic) la pose après son `pointerdown`.
    window.addEventListener('pointerdown', dropEditRequest, true)
    window.addEventListener('wheel', dropEditRequest, { capture: true, passive: true })
    return () => {
      unsubscribeRequest()
      unsubscribeGraph()
      window.removeEventListener('keydown', noteKey, true)
      window.removeEventListener('pointerdown', dropEditRequest, true)
      window.removeEventListener('wheel', dropEditRequest, { capture: true })
    }
  }, [])
}
