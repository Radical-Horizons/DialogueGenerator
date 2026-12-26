/**
 * Fait tomber une demande d'édition restée sans champ (carte hors écran, réponse retirée) dès que
 * l'auteur passe à autre chose : autre sélection, autre scène, clic, molette. Sans cela, le champ
 * s'ouvrait et prenait le focus quand la carte revenait à l'écran, parfois bien plus tard. Le
 * clavier ne la fait pas tomber : on tape souvent avant que le champ soit monté.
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
    const unsubscribe = useGraphStore.subscribe((state, previous) => {
      const sceneChanged = state.documentId !== previous.documentId
      const selectionLeft =
        state.selectedNodeId !== previous.selectedNodeId && state.selectedNodeId !== requestedNodeId()
      if (sceneChanged || selectionLeft) dropEditRequest()
    })
    // En capture : le geste qui pose une demande (un clic) la pose après son `pointerdown`.
    window.addEventListener('pointerdown', dropEditRequest, true)
    window.addEventListener('wheel', dropEditRequest, { capture: true, passive: true })
    return () => {
      unsubscribe()
      window.removeEventListener('pointerdown', dropEditRequest, true)
      window.removeEventListener('wheel', dropEditRequest, { capture: true })
    }
  }, [])
}
