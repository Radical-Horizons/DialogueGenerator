/** Réplique reçue À VALIDER : la garder ou la rejeter est un geste local, que l'enregistrement suit. */
import type { StateCreator } from 'zustand'
import { showUndoToast } from '../../hooks/useNodeRemovalToast'
import { toastManager } from '../toastStore'
import type { GraphState } from '../types/graphState'
import { captureDialogueOrigin, isOriginStillOpen, openDialogueId } from '../utils/dialogueOrigin'
import { runGraphTransaction } from '../utils/runGraphTransaction'

export type PendingReplySlice = Pick<GraphState, 'acceptNode' | 'rejectNode'>

export const createPendingReplySlice: StateCreator<GraphState, [], [], PendingReplySlice> = (set, get) => {
  const nodeNamed = (nodeId: string) => {
    const node = get().nodes.find((n) => n.id === nodeId)
    if (!node) throw new Error(`Réplique ${nodeId} introuvable`)
    return node
  }

  const setStatus = (nodeId: string, status: 'accepted' | 'pending') =>
    runGraphTransaction(
      get,
      set,
      ({ nodes }) => ({ nodes: nodes.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, status } } : n)) }),
      { skipUndo: true },
    )

  return {
    acceptNode: async (nodeId) => {
      if (nodeNamed(nodeId).data.status === 'accepted') return
      const origin = captureDialogueOrigin(get())
      setStatus(nodeId, 'accepted')
      try {
        await get().saveDialogue()
      } catch (err) {
        if (isOriginStillOpen(origin, get())) {
          setStatus(nodeId, 'pending')
          toastManager.show("Réplique non gardée : la scène n'a pas pu être enregistrée. Réessayer.", 'error', 5000)
        } else {
          // Scène quittée pendant l'envoi : la réplique de même id de l'autre scène n'est pas en cause.
          toastManager.show(
            `Une réplique gardée dans « ${origin.label} » n'a pas pu être enregistrée. Rouvrir la scène et la garder à nouveau.`,
            'error',
            8000,
          )
        }
        throw err
      }
    },

    rejectNode: async (nodeId, onRestored) => {
      const { line } = nodeNamed(nodeId).data
      const dialogueId = openDialogueId(get())
      // `deleteNode` défait aussi les liens, dans la même étape : CTRL+Z rend la réplique reliée.
      get().deleteNode(nodeId)
      if (dialogueId) {
        set(({ rejectedReplies }) => ({
          rejectedReplies: {
            ...rejectedReplies,
            [dialogueId]: [...(rejectedReplies[dialogueId] ?? []).filter(({ id }) => id !== nodeId), { id: nodeId, line }],
          },
        }))
      }
      showUndoToast('Réplique rejetée', undefined, onRestored)
      try {
        await get().saveDialogue()
      } catch (err) {
        // Comme toute suppression : l'indicateur dit l'échec, l'autosave relance.
        console.error('Rejet encore à enregistrer :', err)
      }
    },
  }
}
