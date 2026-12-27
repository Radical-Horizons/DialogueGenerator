/**
 * Lot de sélection gardé le temps de l'onglet : une page rechargée en reprend le suivi, ou le rapport
 * déjà payé qui attend sa scène (le serveur oublie un lot une heure après son départ).
 */
import type { BatchGenerateReport } from '../api/batchNodeGeneration'
import type { ContextSelection } from '../types/api'
import type { DialogueRef } from './utils/dialogueOrigin'

export interface KeptSelectionLot {
  jobId: string
  dialogue: DialogueRef
  choiceKeys: Record<string, string[]>
  contexts: Record<string, ContextSelection>
  /** Rapport arrivé, pas encore posé dans la scène. */
  report?: BatchGenerateReport
}

const STORAGE_KEY = 'dialogueGenerator.selectionLot.v1'

export function readKeptLot(): KeptSelectionLot | null {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null') as KeptSelectionLot | null
  } catch {
    return null
  }
}

/** Stockage refusé : la clé part, `isLotKept` est faux et rien ne recharge la page tout seul. */
export function keepLot(lot: KeptSelectionLot | null): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY)
    if (lot) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(lot))
  } catch {
    // Voir `isLotKept`.
  }
}

/** Vrai si la page neuve retrouverait ce lot, et son rapport s'il est arrivé. */
export function isLotKept(jobId: string | null, reportArrived: boolean): boolean {
  const kept = readKeptLot()
  return kept !== null && kept.jobId === jobId && (!reportArrived || kept.report !== undefined)
}
