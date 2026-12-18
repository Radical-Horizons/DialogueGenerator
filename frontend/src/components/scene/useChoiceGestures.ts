/**
 * Ajouter et supprimer une réponse dans la scène (story 18.6, lot B), carte et bloc du Script.
 * Ajouter ouvre aussitôt le champ de la nouvelle réponse ; supprimer ne demande rien et propose
 * d'annuler dans un toast (board `Gestes` n° 02). « Annuler » ne défait que la suppression : si
 * une autre étape l'a recouverte (une frappe ailleurs, un CTRL+Z), il ne fait rien.
 * Story 20.10 : le toast se pose dans la région de la scène, en bas de la surface d'écriture.
 * Story 20.18 lot C : même toast que la suppression d'une réplique (`showUndoToast`), 6 s.
 */
import { useCallback } from 'react'
import { showUndoToast } from '../../hooks/useNodeRemovalToast'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'
import { readScriptPath, useScriptPathStore } from '../../store/scriptPathStore'
import { pathAfterChoiceRemoved } from '../../utils/scriptPath'
import { choiceKeyOf } from '../../utils/stableChoiceId'

export const CHOICE_REMOVED_TOAST = 'Réponse supprimée'

/** Le chemin du Script range des index de réponse : il suit la suppression. */
function keepScriptPathOnRemoval(nodeId: string, choiceKey: string): () => void {
  const { documentId, document, nodes } = useGraphStore.getState()
  const docNodes = (document as { nodes?: unknown } | null)?.nodes
  const choices = (nodes.find((n) => n.id === nodeId)?.data?.choices ?? []) as unknown[]
  const removedIndex = choices.findIndex((c, i) => choiceKeyOf(c, i) === choiceKey)
  if (!documentId || !docNodes || removedIndex < 0) return () => {}
  const next = pathAfterChoiceRemoved(docNodes, readScriptPath(documentId), nodeId, removedIndex)
  return () => {
    if (next) useScriptPathStore.getState().setPath(documentId, next)
  }
}

export function useChoiceGestures(nodeId: string): {
  addChoice: () => void
  /** Vrai si la réponse a été retirée. */
  removeChoice: (choiceKey: string) => boolean
} {
  const addChoice = useCallback(() => {
    const { addChoice: add, clearDocumentFieldError } = useGraphStore.getState()
    const choiceKey = add(nodeId)
    if (choiceKey === null) return
    clearDocumentFieldError(nodeId, 'choices')
    useGraphViewStore.getState().requestChoiceEdit(nodeId, choiceKey)
  }, [nodeId])

  const removeChoice = useCallback(
    (choiceKey: string) => {
      const { removeChoice: remove, clearDocumentFieldError } = useGraphStore.getState()
      const updateScriptPath = keepScriptPathOnRemoval(nodeId, choiceKey)
      if (!remove(nodeId, choiceKey)) return false
      updateScriptPath()
      clearDocumentFieldError(nodeId, 'choices')
      showUndoToast(CHOICE_REMOVED_TOAST)
      return true
    },
    [nodeId]
  )

  return { addChoice, removeChoice }
}
