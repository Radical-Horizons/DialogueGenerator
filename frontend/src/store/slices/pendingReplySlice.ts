/** Réplique reçue À VALIDER : la garder ou la rejeter est un geste local, que l'enregistrement suit. */
import type { StateCreator } from 'zustand'
import { markNodeDeleted } from '../../api/llmUsage'
import type { SaveOutcome } from '../../types/graph'
import { toastManager } from '../toastStore'
import type { GraphState } from '../types/graphState'
import { captureDialogueOrigin, isOriginStillOpen, openDialogueId } from '../utils/dialogueOrigin'
import { runGraphTransaction } from '../utils/runGraphTransaction'

export type PendingReplySlice = Pick<GraphState, 'acceptNode' | 'rejectNode'>

export const createPendingReplySlice: StateCreator<GraphState, [], [], PendingReplySlice> = (set, get) => {
  const nodeNamed = (nodeId: string) => {
    const node = get().nodes.find((n) => n.id === nodeId)
    if (!node) throw new Error(`Nœud ${nodeId} introuvable`)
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
          toastManager.show('Impossible de sauvegarder l’acceptation. Réessayez.', 'error', 5000)
        } else {
          // Scène quittée pendant l'envoi : la réplique de même id de l'autre scène n'est pas en cause.
          toastManager.show(
            `L’acceptation du nœud ${nodeId} dans « ${origin.label} » n’a pas pu être enregistrée.`,
            'error',
            8000,
          )
        }
        throw err
      }
    },

    rejectNode: async (nodeId) => {
      nodeNamed(nodeId)
      const dialogueId = openDialogueId(get())
      // `deleteNode` défait aussi les liens, dans la même étape : CTRL+Z rend la réplique reliée.
      get().deleteNode(nodeId)
      toastManager.show('Nœud rejeté', 'info', 3000)
      let saved: SaveOutcome
      try {
        saved = await get().saveDialogue()
      } catch (err) {
        // Comme toute suppression : l'indicateur dit l'échec, l'autosave relance.
        console.error('Rejet encore à enregistrer :', err)
        return
      }
      // Derrière un envoi en cours, l'enregistrement part à son tour : une autre scène a pu s'ouvrir avant.
      if (saved.filename !== dialogueId) return
      markNodeDeleted(nodeId, dialogueId).catch((err) => {
        console.warn('Coût de la réplique rejetée non marqué :', err)
      })
    },
  }
}
