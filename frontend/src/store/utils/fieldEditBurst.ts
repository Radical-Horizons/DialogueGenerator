import type { GraphSnapshot, GraphState } from '../types/graphState'
import { runGraphTransaction } from './runGraphTransaction'
import { isSceneReadOnly } from './sceneAccess'

/**
 * Une pause de saisie au moins aussi longue clôt l'étape d'undo en cours (story 18.4) :
 * coalescer évite qu'une minute de frappe vide les 50 snapshots de l'historique structurel.
 */
const UNDO_COALESCE_WINDOW_MS = 1000

/**
 * Rafale de saisie en cours : tant qu'elle dure, ses écritures partagent la même étape d'undo.
 * Liée au snapshot qu'elle a poussé : un undo ou une autre transaction la clôt d'office.
 */
let lastFieldEdit: { key: string; at: number; snapshot: GraphSnapshot | undefined } | null = null

function topUndoSnapshot(state: GraphState): GraphSnapshot | undefined {
  return state.undoStack[state.undoStack.length - 1]
}

type GraphGet = () => GraphState
type GraphSet = (partial: Partial<GraphState>) => void

/** Écrit une saisie ; `continuesBurst` : la rafale en cours sur cette clé a déjà ouvert son étape d'undo. */
export function writeInFieldBurst(get: GraphGet, editKey: string, write: (continuesBurst: boolean) => void): void {
  // Rien ne s'écrit : ouvrir une rafale priverait la scène suivante de sa première étape d'undo.
  if (isSceneReadOnly(get())) return
  const now = Date.now()
  const continuesBurst =
    lastFieldEdit !== null &&
    lastFieldEdit.key === editKey &&
    now - lastFieldEdit.at < UNDO_COALESCE_WINDOW_MS &&
    lastFieldEdit.snapshot === topUndoSnapshot(get())

  write(continuesBurst)

  lastFieldEdit = { key: editKey, at: now, snapshot: topUndoSnapshot(get()) }
}

/** Écrit une saisie : une rafale sur la même clé partage l'étape d'undo de son début. */
export function commitFieldEdit(
  get: GraphGet,
  set: GraphSet,
  editKey: string,
  patch: Partial<GraphState>,
  skipMarkDirty: boolean
): void {
  writeInFieldBurst(get, editKey, (continuesBurst) =>
    runGraphTransaction(get, set, () => patch, {
      skipUndo: continuesBurst,
      skipMarkDirty,
      skipSyncDoc: true,
    }),
  )
}

/** La saisie qui suit ouvre sa propre étape d'undo, même dans le champ d'avant. */
export function endFieldEditBurst(): void {
  lastFieldEdit = null
}
