/** Réplique reçue À VALIDER : la garder ou la rejeter, dans la scène où l'auteur l'a demandé. */
import type { StateCreator } from 'zustand'
import * as graphAPI from '../../api/graph'
import { markNodeDeleted } from '../../api/llmUsage'
import { syncDocAndLayout } from '../../utils/syncDocLayout'
import { toastManager } from '../toastStore'
import type { GraphState } from '../types/graphState'
import { captureDialogueOrigin, isOriginStillOpen } from '../utils/dialogueOrigin'

/** Annonce sur une scène quittée : le temps de lire laquelle. */
const showToast = (message: string, type: 'warning' | 'error') => toastManager.show(message, type, 8000)

function withStatus(state: GraphState, nodeId: string, status: 'accepted' | 'pending') {
  const nodes = state.nodes.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, status } } : n))
  return { nodes, ...syncDocAndLayout(nodes, state.edges, state.layout, state.document) }
}

export type PendingReplySlice = Pick<GraphState, 'acceptNode' | 'rejectNode'>

export const createPendingReplySlice: StateCreator<GraphState, [], [], PendingReplySlice> = (set, get) => ({
  acceptNode: async (nodeId: string) => {
    const state = get()
    const node = state.nodes.find((n) => n.id === nodeId)
    if (!node) throw new Error(`Nœud ${nodeId} introuvable`)
    if (node.data.status === 'accepted') return
    const origin = captureDialogueOrigin(state)

    set((current) => withStatus(current, nodeId, 'accepted'))

    try {
      const dialogueId = get().dialogueMetadata.filename || 'current'
      await graphAPI.acceptNode(dialogueId, nodeId)
      if (!isOriginStillOpen(origin, get())) {
        showToast(
          `Vous avez changé de dialogue pendant l’acceptation : vérifiez le nœud ${nodeId} dans « ${origin.label} ».`,
          'warning',
        )
        return
      }
      await get().saveDialogue()
      if (isOriginStillOpen(origin, get())) get().markDirty()
    } catch (err) {
      if (!isOriginStillOpen(origin, get())) {
        showToast(
          `L’acceptation du nœud ${nodeId} dans « ${origin.label} » n’a pas pu être enregistrée.`,
          'error',
        )
        throw err
      }
      set((current) => withStatus(current, nodeId, 'pending'))
      toastManager.show(
        'Impossible de sauvegarder l\u2019acceptation. Réessayez.',
        'error',
        5000
      )
      throw err
    }
  },

  rejectNode: async (nodeId: string) => {
    const state = get()
    const node = state.nodes.find((n) => n.id === nodeId)
    if (!node) throw new Error(`Nœud ${nodeId} introuvable`)

    const dialogueId = state.dialogueMetadata.filename || 'current'
    const origin = captureDialogueOrigin(state)
    try {
      await graphAPI.rejectNode(dialogueId, nodeId)
      if (!isOriginStillOpen(origin, get())) {
        showToast(
          `Vous avez changé de dialogue : le rejet n’a pas été appliqué, le nœud ${nodeId} est toujours dans « ${origin.label} ».`,
          'warning',
        )
        return
      }
      // Marquer le nœud comme supprimé dans l'historique des coûts (AC#5)
      markNodeDeleted(nodeId, dialogueId).catch((err) => {
        console.warn('mark-node-deleted non-critique:', err)
      })
    } catch (err) {
      console.error('Erreur lors du rejet du nœud:', err)
      toastManager.show(
        isOriginStillOpen(origin, get())
          ? 'Impossible de rejeter le nœud. Réessayez.'
          : `Impossible de rejeter le nœud ${nodeId} de « ${origin.label} ».`,
        'error',
        5000,
      )
      throw err
    }

    try {
      // `deleteNode` défait aussi les liens, dans la même étape : CTRL+Z rend la réplique reliée.
      get().deleteNode(nodeId)
      await get().saveDialogue()

      toastManager.show('Nœud rejeté', 'info', 3000)
      if (isOriginStillOpen(origin, get())) get().markDirty()
    } catch (err) {
      console.error('Erreur après rejet (sauvegarde):', err)
      toastManager.show(
        'Nœud retiré du graphe mais la sauvegarde a échoué. Réessayez de sauvegarder.',
        'error',
        5000
      )
      throw err
    }
  },
})
