/**
 * Supprimer sans question (story 20.18 lot C, board `Gestes` n° 02) : une réplique (menu de la
 * carte, Suppr, Retour arrière) ou une sélection multiple part en une seule étape d'undo, puis un toast de 6 s propose « Annuler CTRL+Z ». Même modèle que la
 * suppression d'une réponse (`useChoiceGestures`, story 18.6) : « Annuler » ne défait que si la
 * suppression est encore au sommet de la pile ; si une autre étape l'a recouverte (une frappe, un
 * CTRL+Z), il ne fait rien. Supprimer une scène, elle, garde sa confirmation.
 *
 * Le toast se pose dans la région de la scène quand elle est montée, sinon dans le conteneur
 * global.
 */
import { toastManager, UNDO_TOAST_MS } from '../store/toastStore'
import { useGraphStore } from '../store/graphStore'

const topOfUndoStack = () => {
  const { undoStack } = useGraphStore.getState()
  return undoStack[undoStack.length - 1]
}

/** Un seul toast d'annulation à la fois : celui d'avant ne pourrait plus rien annuler. */
let lastUndoToastId: string | null = null

/**
 * Toast « message · Annuler », 6 s, barre de décompte. `hint` : la touche qui ferait pareil ; absente
 * quand le geste n'est pas une étape d'annulation (option rejetée).
 */
export function showCancelToast(message: string, cancel: () => void, hint?: string): void {
  if (lastUndoToastId !== null) toastManager.remove(lastUndoToastId)
  lastUndoToastId = toastManager.show(
    message,
    'info',
    UNDO_TOAST_MS,
    [
      {
        label: 'Annuler',
        hint,
        style: 'primary',
        action: cancel,
      },
    ],
    { placement: 'scene', countdown: true },
  )
}

/**
 * Toast « message · Annuler CTRL+Z ». À appeler juste après l'étape à annuler : il retient le sommet
 * de la pile d'undo du moment, ou l'étape qu'on lui donne.
 */
export function showUndoToast(message: string, step = topOfUndoStack()): void {
  const cancel = () => {
    if (step !== undefined && topOfUndoStack() === step) useGraphStore.getState().undo()
  }
  showCancelToast(message, cancel, 'CTRL+Z')
}

const isTestNodeId = (id: string) => id.startsWith('test-node-') || id.startsWith('test:')

/** « Réplique supprimée », « 3 répliques supprimées » ; une barre de test seule : « Test supprimé ». */
export function nodeRemovalMessage(deletedIds: readonly string[], types: ReadonlyMap<string, string | undefined>): string {
  const replies = deletedIds.filter((id) => types.get(id) !== 'testNode' && !isTestNodeId(id)).length
  if (replies === 0) {
    return deletedIds.length === 1 ? 'Test supprimé' : `${deletedIds.length} tests supprimés`
  }
  return replies === 1 ? 'Réplique supprimée' : `${replies} répliques supprimées`
}

export interface NodeRemovalResult {
  deleted: string[]
  failed: Array<{ id: string; reason?: string }>
}

/** Retire les nœuds en une étape d'undo, puis pose le toast d'annulation s'il en est parti un. */
export function removeNodesWithUndoToast(nodeIds: readonly string[]): NodeRemovalResult {
  const ids = [...new Set(nodeIds)]
  if (ids.length === 0) return { deleted: [], failed: [] }
  const graph = useGraphStore.getState()
  const types = new Map(graph.nodes.map((node) => [node.id, node.type]))
  const result = graph.batchDeleteNodes(ids)
  if (result.deleted.length > 0) showUndoToast(nodeRemovalMessage(result.deleted, types))
  return result
}
