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

/** Étape que défait le toast affiché, quand il porte sur la pile. */
let undoToast: { toastId: string; step: ReturnType<typeof topOfUndoStack> } | null = null

/** Après un CTRL+Z : le toast de l'étape défaite s'en va, son « Annuler » ne ferait plus rien. */
export function dismissSpentUndoToast(): void {
  if (!undoToast || topOfUndoStack() === undoToast.step) return
  toastManager.remove(undoToast.toastId)
  undoToast = null
}

/** Geste affiché par un toast sans être une étape d'annulation : CTRL+Z doit le défaire d'abord. */
let outsideStack: { toastId: string; step: ReturnType<typeof topOfUndoStack>; cancel: () => void } | null = null

/**
 * Toast « message · Annuler CTRL+Z », 6 s, barre de décompte, pour un geste hors de la pile (option
 * rejetée). Tant qu'il est affiché et qu'aucune étape n'a suivi, CTRL+Z fait ce que fait son bouton.
 */
export function showCancelToast(message: string, cancel: () => void): void {
  const toastId = showCountdownToast(message, cancel)
  outsideStack = { toastId, step: topOfUndoStack(), cancel }
}

function pendingCancel() {
  const shown = outsideStack && toastManager.getToasts().some((toast) => toast.id === outsideStack?.toastId)
  return shown && outsideStack?.step === topOfUndoStack() ? outsideStack : null
}

export const canCancelOutsideStack = (): boolean => pendingCancel() !== null

/** À essayer avant l'undo du store ; faux s'il n'y a rien à défaire avant lui. */
export function cancelOutsideStack(): boolean {
  const pending = pendingCancel()
  if (!pending) return false
  outsideStack = null
  toastManager.remove(pending.toastId)
  pending.cancel()
  return true
}

function showCountdownToast(message: string, cancel: () => void): string {
  if (lastUndoToastId !== null) toastManager.remove(lastUndoToastId)
  lastUndoToastId = toastManager.show(
    message,
    'info',
    UNDO_TOAST_MS,
    [
      {
        label: 'Annuler',
        hint: 'CTRL+Z',
        style: 'primary',
        action: cancel,
      },
    ],
    { placement: 'scene', countdown: true },
  )
  return lastUndoToastId
}

/**
 * Toast « message · Annuler CTRL+Z ». À appeler juste après l'étape à annuler : il retient le sommet
 * de la pile d'undo du moment, ou l'étape qu'on lui donne. `onUndone` : après un « Annuler » qui a défait.
 */
export function showUndoToast(message: string, step = topOfUndoStack(), onUndone?: () => void): void {
  const toastId = showCountdownToast(message, () => {
    if (step === undefined || topOfUndoStack() !== step) return
    useGraphStore.getState().undo()
    onUndone?.()
  })
  undoToast = { toastId, step }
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
