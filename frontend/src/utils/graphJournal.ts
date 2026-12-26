/**
 * Journal IndexedDB d'un dialogue (ADR-006, story 20.28).
 *
 * Une entrée par document : exactement ce que le dernier enregistrement non acquitté a envoyé
 * (document, fiche, disposition, flags) et la révision d'où il part. Écrite une fois par
 * `saveDialogue`, avant le PUT ; effacée à l'acquittement. Relue à l'ouverture de la scène pour
 * proposer la reprise après un plantage.
 */
import { create } from 'zustand'
import type { SceneSheet } from './sceneSheet'
import type { DialogueFlagBinding } from '../types/dialogueFlags'
import { UNITY_SCHEMA_VERSION } from './unitySchemaVersion'

const DB_NAME = 'DialogueGenerator_GraphJournal'
// v2 : l'entrée n'a plus rien de commun avec l'ancien couple snapshot/pending, jamais relu.
const DB_VERSION = 2
const STORE_NAME = 'entries'
const LEGACY_STORE_NAME = 'documents'

export interface JournalEntry {
  documentId: string
  /** `clientSeq` de l'instantané enregistré. */
  seq: number
  /** Révision du document sur laquelle le PUT est parti. */
  baseRevision: number
  savedAt: number
  /** Document envoyé, sans la fiche. */
  document: Record<string, unknown>
  scene: SceneSheet | null
  /** Disposition telle que le PUT l'envoie (forme persistée). */
  layout: Record<string, unknown>
  flagBindings: DialogueFlagBinding[]
  /**
   * Ce que l'enregistrement perdu modifiait hors du graphe. Le reste n'est pas repris : la
   * version du serveur, peut-être plus récente, est gardée, comme sur un 409 de l'autosave.
   */
  dirty: { scene: boolean; title: boolean; flags: boolean }
}

interface JournalAvailabilityState {
  available: boolean
}

/** Passe à faux au premier refus d'IndexedDB ; le journal est alors coupé pour la session. */
export const useJournalAvailability = create<JournalAvailabilityState>(() => ({ available: true }))

let dbPromise: Promise<IDBDatabase> | null = null
/** File unique : écritures, acquittements et suppressions s'appliquent dans l'ordre d'appel. */
let queue: Promise<unknown> = Promise.resolve()
const lastWrittenSeq = new Map<string, number>()
/** Dernière écriture demandée par document, connue dès l'appel (la file, elle, est asynchrone). */
const requested = new Map<string, { seq: number; baseRevision: number }>()

function markUnavailable(error: unknown): void {
  if (useJournalAvailability.getState().available) {
    console.warn('Journal local indisponible :', error)
    useJournalAvailability.setState({ available: false })
  }
}

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  const opening = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB not available'))
      return
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'))
    // Bloquée par un onglet de l'ancienne version : l'ouverture attend qu'il cède.
    request.onupgradeneeded = () => {
      const db = request.result
      if (db.objectStoreNames.contains(LEGACY_STORE_NAME)) db.deleteObjectStore(LEGACY_STORE_NAME)
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'documentId' })
      }
    }
    request.onsuccess = () => {
      const db = request.result
      // Une autre version de l'app ouverte ailleurs : céder, la connexion suivante se rouvrira.
      db.onversionchange = () => {
        db.close()
        dbPromise = null
      }
      resolve(db)
    }
  })
  dbPromise = opening
  // Un échec d'ouverture ne reste pas en cache : la prochaine opération retente.
  opening.catch(() => {
    if (dbPromise === opening) dbPromise = null
  })
  return opening
}

function run<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, mode)
        const request = operation(transaction.objectStore(STORE_NAME))
        let result: T
        request.onsuccess = () => {
          result = request.result
        }
        transaction.oncomplete = () => resolve(result)
        transaction.onabort = () => reject(transaction.error ?? request.error)
        transaction.onerror = () => reject(transaction.error ?? request.error)
      }),
  )
}

function enqueue<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work)
  queue = next.catch(() => undefined)
  return next
}

/**
 * Une entrée écrite avant une montée de version porte la version de format de l'époque : comparée
 * telle quelle, une saisie déjà enregistrée passerait pour différente de celle du serveur.
 */
function atCurrentFormat(entry: JournalEntry): JournalEntry {
  return { ...entry, document: { ...entry.document, schemaVersion: UNITY_SCHEMA_VERSION } }
}

/** Rien n'est relayé en erreur : un échec coupe le journal et se lit dans `useJournalAvailability`. */
export function writeJournalEntry(entry: JournalEntry): Promise<void> {
  if (!useJournalAvailability.getState().available) return Promise.resolve()
  requested.set(entry.documentId, { seq: entry.seq, baseRevision: entry.baseRevision })
  return enqueue(async () => {
    if (!useJournalAvailability.getState().available) return
    lastWrittenSeq.set(entry.documentId, entry.seq)
    await run('readwrite', (store) => store.put(entry))
  }).catch(markUnavailable)
}

/**
 * Le PUT de l'instantané `seq` est acquitté. L'entrée s'efface sans être relue, sauf si une
 * écriture plus récente est passée depuis : elle attend son propre acquittement.
 */
export function acknowledgeJournal(documentId: string, seq: number): Promise<void> {
  if (!useJournalAvailability.getState().available) return Promise.resolve()
  if ((requested.get(documentId)?.seq ?? -1) <= seq) requested.delete(documentId)
  return enqueue(async () => {
    const written = lastWrittenSeq.get(documentId)
    if (written !== undefined && written > seq) return
    lastWrittenSeq.delete(documentId)
    await run('readwrite', (store) => store.delete(documentId))
  }).catch(markUnavailable)
}

export function readJournalEntry(documentId: string): Promise<JournalEntry | null> {
  if (!useJournalAvailability.getState().available) return Promise.resolve(null)
  return enqueue(async () => {
    const entry = await run<JournalEntry | undefined>('readonly', (store) => store.get(documentId))
    return entry ?? null
  }).catch((error: unknown) => {
    markUnavailable(error)
    return null
  }).then((entry) => entry && atCurrentFormat(entry))
}

export function discardJournal(documentId: string): Promise<void> {
  if (!useJournalAvailability.getState().available) return Promise.resolve()
  requested.delete(documentId)
  return enqueue(async () => {
    lastWrittenSeq.delete(documentId)
    await run('readwrite', (store) => store.delete(documentId))
  }).catch(markUnavailable)
}

/** Vrai si l'instantané `seq`, posé sur `baseRevision`, a déjà été demandé au journal. */
export function isJournaled(documentId: string, seq: number, baseRevision: number): boolean {
  const last = requested.get(documentId)
  return last !== undefined && last.seq === seq && last.baseRevision === baseRevision
}

/** Tests : ferme la connexion et repart d'un journal disponible. */
export async function resetGraphJournalForTests(): Promise<void> {
  await queue
  const pending = dbPromise
  dbPromise = null
  queue = Promise.resolve()
  lastWrittenSeq.clear()
  requested.clear()
  useJournalAvailability.setState({ available: true })
  try {
    const db = await pending
    db?.close()
  } catch {
    // Connexion jamais ouverte.
  }
}
