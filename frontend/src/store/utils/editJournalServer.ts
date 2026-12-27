/**
 * Journal d'édition face au serveur : refus et conflits, réunion avec sa version, et journaux quittés
 * avant d'avoir pu être lus ou enregistrés, qui s'enregistrent seuls.
 */
import { getEditJournal, putEditJournal } from '../../api/editJournal'
import type { EditJournalEntry, EditJournalGetResponse } from '../../types/editJournal'
import { mergeEditJournals, readEditJournal } from '../../utils/editJournalModel'
import { keepDisplacedOptions } from '../receivedTexts'

/** Relectures automatiques après un échec : chacune attend plus longtemps, la dernière se répète. */
export const EDIT_JOURNAL_RETRY_DELAYS_MS = [2_000, 5_000, 15_000, 60_000]

export const retryDelay = (attempt: number) =>
  EDIT_JOURNAL_RETRY_DELAYS_MS[Math.min(attempt, EDIT_JOURNAL_RETRY_DELAYS_MS.length - 1)]

/** Journal d'ici et dernière révision connue du serveur, 1 s'il n'a jamais été lu. */
export interface LocalJournal {
  entries: Record<string, EditJournalEntry>
  revision: number
  /** Ce que le serveur tient à cette révision : une option qui n'est plus que là a été retirée ici. */
  acknowledged: Record<string, EditJournalEntry>
}

/** Journal quitté sans avoir pu être lu ou enregistré : ce que l'auteur y a ajouté. */
export interface LeftJournal extends LocalJournal {
  touched: Set<string>
  timer: ReturnType<typeof setTimeout> | null
}
const leftJournals = new Map<string, LeftJournal>()

export function errorStatus(error: unknown): number | undefined {
  return (error as { response?: { status?: number } })?.response?.status
}

/** Refus durable (droits, document absent) : relire ne changerait rien. */
export function isWorthRetrying(error: unknown): boolean {
  const status = errorStatus(error)
  return status === undefined || status >= 500 || status === 408 || status === 429
}

/** Version du serveur qu'un 409 rapporte. */
export function conflictOf(error: unknown): EditJournalGetResponse | null {
  const response = (error as { response?: { status?: number; data?: EditJournalGetResponse } })?.response
  return response?.status === 409 && typeof response.data?.revision === 'number' ? response.data : null
}

/** Journal tel que le serveur le tient. */
export function journalOf({ journal, revision }: EditJournalGetResponse): LocalJournal {
  const { entries } = readEditJournal(journal)
  return { entries, revision, acknowledged: entries }
}

/**
 * Journal d'ici et du serveur réunis ; une option en trop va aux textes sans place. Scène revenue
 * d'une sauvegarde après la révision d'ici : le journal du serveur a reculé, toutes nos options lui
 * sont à rendre, pas seulement celles changées depuis le dernier enregistrement (`touched`).
 */
export function mergeWithServer(
  dialogueId: string,
  { entries, revision, acknowledged }: LocalJournal,
  server: EditJournalGetResponse,
  touched: Set<string>,
): LocalJournal {
  if ((server.recoveredRevision ?? 0) > revision) {
    for (const [nodeId, { variants, provenance }] of Object.entries(entries)) {
      if (variants || provenance) touched.add(nodeId)
    }
  }
  const theirs = journalOf(server)
  const { journal, displaced } = mergeEditJournals({ entries }, theirs, touched, acknowledged)
  keepDisplacedOptions(dialogueId, displaced)
  return { ...theirs, entries: journal.entries }
}

/** Rend le journal quitté de cette scène, qui se rouvre : il ne s'enregistre plus de son côté. */
export function takeLeftJournal(dialogueId: string): LeftJournal | null {
  const left = leftJournals.get(dialogueId) ?? null
  if (left?.timer) clearTimeout(left.timer)
  leftJournals.delete(dialogueId)
  return left
}

export function forgetLeftJournals(): void {
  for (const dialogueId of [...leftJournals.keys()]) takeLeftJournal(dialogueId)
}

export function leaveJournal(
  dialogueId: string,
  { entries, revision, acknowledged }: LocalJournal,
  touched: ReadonlySet<string>,
): void {
  const left: LeftJournal = { entries, revision, acknowledged, touched: new Set(touched), timer: null }
  takeLeftJournal(dialogueId)
  leftJournals.set(dialogueId, left)
  void saveLeftJournal(dialogueId, left, 0)
}

/** Fusionne et enregistre un journal quitté ; réessaie tant que la scène n'est pas rouverte. */
async function saveLeftJournal(dialogueId: string, left: LeftJournal, attempt: number): Promise<void> {
  try {
    const response = await getEditJournal(dialogueId)
    if (leftJournals.get(dialogueId) !== left) return
    const { entries, revision } = mergeWithServer(dialogueId, left, response, left.touched)
    await putEditJournal(dialogueId, { journal: { entries }, revision })
    if (leftJournals.get(dialogueId) === left) leftJournals.delete(dialogueId)
  } catch (error) {
    if (leftJournals.get(dialogueId) !== left) return
    console.warn('Journal d’édition quitté, non enregistré :', error)
    // Un 409 se rejoue comme une panne : la relecture prendra la nouvelle révision.
    if (!isWorthRetrying(error) && !conflictOf(error)) return
    left.timer = setTimeout(() => void saveLeftJournal(dialogueId, left, attempt + 1), retryDelay(attempt))
  }
}

/** Journal d'un dialogue quitté : enregistré à part, avec une relance après un 409. */
export async function saveDetached(dialogueId: string, journal: LocalJournal, touched: Set<string>): Promise<void> {
  const { entries, revision } = journal
  try {
    await putEditJournal(dialogueId, { journal: { entries }, revision })
  } catch (error) {
    const conflict = conflictOf(error)
    if (!conflict) {
      console.warn('Journal d’édition non enregistré :', error)
      if (isWorthRetrying(error)) leaveJournal(dialogueId, journal, touched)
      return
    }
    const merged = mergeWithServer(dialogueId, journal, conflict, touched)
    try {
      await putEditJournal(dialogueId, { journal: { entries: merged.entries }, revision: merged.revision })
    } catch (retryError) {
      console.warn('Journal d’édition non enregistré :', retryError)
      if (isWorthRetrying(retryError) || conflictOf(retryError)) leaveJournal(dialogueId, journal, touched)
    }
  }
}
