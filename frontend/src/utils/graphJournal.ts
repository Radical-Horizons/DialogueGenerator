/**
 * Journal IndexedDB d'un dialogue (ADR-006, story 20.28).
 *
 * Une entrée par compte et par document : exactement ce que le dernier enregistrement non acquitté a
 * envoyé (document, fiche, disposition, flags), l'état et la révision d'où il part. Écrite une fois
 * par `saveDialogue`, avant le PUT ; effacée à l'acquittement. Relue à l'ouverture de la scène pour
 * proposer la reprise après un plantage, au compte qui l'a écrite seulement : un poste se partage.
 */
import { create } from 'zustand'
import type { StoredScene } from '../store/types/graphState'
import type { SceneSheet } from './sceneSheet'
import type { DialogueFlagBinding } from '../types/dialogueFlags'
import { UNITY_SCHEMA_VERSION } from './unitySchemaVersion'

const DB_NAME = 'DialogueGenerator_GraphJournal'
// v3 : une entrée par compte. Celles de la v2, sans compte, y passent sous `UNOWNED`.
const DB_VERSION = 3
const STORE_NAME = 'entriesByUser'
const V1_STORE_NAME = 'documents'
const V2_STORE_NAME = 'entries'

/** Entrée d'avant la v3 : reprise par le premier compte qui rouvre sa scène, rien ne dit à qui elle est. */
const UNOWNED = ''

export interface JournalKey {
  /** Compte dont c'est la saisie. */
  userId: string
  documentId: string
}

export interface JournalEntry extends JournalKey {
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
  /** Dernier état acquitté par le serveur quand cette saisie a été copiée : base de la fusion à la reprise. */
  base?: StoredScene | null
  /** Envois restés sans réponse : si le serveur tient l'un d'eux, il n'a pas été modifié ailleurs. */
  sentSaveIds?: string[]
  /** Entrée d'avant la v3, sans `base` : ce qu'elle modifiait hors du graphe. */
  dirty?: { scene: boolean; title: boolean; flags: boolean }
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
/** Dernière écriture demandée par compte et document, connue dès l'appel (la file, elle, est asynchrone). */
const requested = new Map<string, { seq: number; baseRevision: number }>()

const mapKey = ({ userId, documentId }: JournalKey) => JSON.stringify([userId, documentId])
const storeKey = ({ userId, documentId }: JournalKey): IDBValidKey => [userId, documentId]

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
      if (db.objectStoreNames.contains(V1_STORE_NAME)) db.deleteObjectStore(V1_STORE_NAME)
      const entries = db.createObjectStore(STORE_NAME, { keyPath: ['userId', 'documentId'] })
      if (!db.objectStoreNames.contains(V2_STORE_NAME)) return
      const former = request.transaction!.objectStore(V2_STORE_NAME).getAll()
      former.onsuccess = () => {
        for (const entry of former.result) entries.put({ ...entry, userId: UNOWNED })
        db.deleteObjectStore(V2_STORE_NAME)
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
  requested.set(mapKey(entry), { seq: entry.seq, baseRevision: entry.baseRevision })
  return enqueue(async () => {
    if (!useJournalAvailability.getState().available) return
    lastWrittenSeq.set(mapKey(entry), entry.seq)
    await run('readwrite', (store) => store.put(entry))
  }).catch(markUnavailable)
}

/**
 * Le PUT de l'instantané `seq` est acquitté. L'entrée s'efface sans être relue, sauf si une
 * écriture plus récente est passée depuis : elle attend son propre acquittement.
 */
export function acknowledgeJournal(key: JournalKey, seq: number): Promise<void> {
  if (!useJournalAvailability.getState().available) return Promise.resolve()
  const id = mapKey(key)
  if ((requested.get(id)?.seq ?? -1) <= seq) requested.delete(id)
  return enqueue(async () => {
    const written = lastWrittenSeq.get(id)
    if (written !== undefined && written > seq) return
    lastWrittenSeq.delete(id)
    await run('readwrite', (store) => store.delete(storeKey(key)))
  }).catch(markUnavailable)
}

export function readJournalEntry(key: JournalKey): Promise<JournalEntry | null> {
  if (!useJournalAvailability.getState().available) return Promise.resolve(null)
  return enqueue(async () => {
    const readAt = (at: JournalKey) =>
      run<JournalEntry | undefined>('readonly', (store) => store.get(storeKey(at)))
    const own = await readAt(key)
    if (own) return own
    const unownedKey = { ...key, userId: UNOWNED }
    const unowned = await readAt(unownedKey)
    if (!unowned) return null
    const adopted = { ...unowned, userId: key.userId }
    await run('readwrite', (store) => {
      store.put(adopted)
      return store.delete(storeKey(unownedKey))
    })
    return adopted
  }).catch((error: unknown) => {
    markUnavailable(error)
    return null
  }).then((entry) => entry && atCurrentFormat(entry))
}

export function discardJournal(key: JournalKey): Promise<void> {
  if (!useJournalAvailability.getState().available) return Promise.resolve()
  requested.delete(mapKey(key))
  return enqueue(async () => {
    lastWrittenSeq.delete(mapKey(key))
    await run('readwrite', (store) => store.delete(storeKey(key)))
  }).catch(markUnavailable)
}

/** Vrai si l'instantané `seq`, posé sur `baseRevision`, a déjà été demandé au journal. */
export function isJournaled(key: JournalKey, seq: number, baseRevision: number): boolean {
  const last = requested.get(mapKey(key))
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
