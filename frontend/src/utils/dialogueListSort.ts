/**
 * Tri de la bibliothèque de dialogues (Story 8.4 / FR83) et de l'Accueil des scènes
 * (story 20.26 lot B) : un seul comparateur, une préférence `localStorage` par liste.
 */
import type { UnityDialogueMetadata } from '../types/api'
import { getDialogueDisplayTitle } from './formatDialogueTitle'

export const DIALOGUE_LIST_SORT_STORAGE_KEY = 'dialogueGenerator.dialogueListSort'

export const DIALOGUE_LIST_SORT_TYPES = [
  'name-asc',
  'name-desc',
  'date-desc',
  'date-asc',
  'size-desc',
  'size-asc',
] as const

export type PersistedDialogueListSortType = (typeof DIALOGUE_LIST_SORT_TYPES)[number]

export const DEFAULT_DIALOGUE_LIST_SORT: PersistedDialogueListSortType = 'date-desc'

/**
 * Indique si une valeur brute est un tri de liste reconnu.
 */
export function isDialogueListSortType(
  value: unknown
): value is PersistedDialogueListSortType {
  return (
    typeof value === 'string' &&
    (DIALOGUE_LIST_SORT_TYPES as readonly string[]).includes(value)
  )
}

/**
 * Charge la préférence de tri depuis localStorage.
 * Valeur absente ou invalide → `date-desc` (défaut Story 8.1).
 */
export function loadDialogueListSort(
  storageKey: string = DIALOGUE_LIST_SORT_STORAGE_KEY
): PersistedDialogueListSortType {
  if (typeof localStorage === 'undefined') {
    return DEFAULT_DIALOGUE_LIST_SORT
  }
  try {
    const raw = localStorage.getItem(storageKey)
    if (isDialogueListSortType(raw)) {
      return raw
    }
  } catch {
    // Quota / mode privé : ignorer et retomber sur le défaut.
  }
  return DEFAULT_DIALOGUE_LIST_SORT
}

/**
 * Persiste la préférence de tri dans localStorage.
 */
export function saveDialogueListSort(
  sort: PersistedDialogueListSortType,
  storageKey: string = DIALOGUE_LIST_SORT_STORAGE_KEY
): void {
  if (typeof localStorage === 'undefined') {
    return
  }
  try {
    localStorage.setItem(storageKey, sort)
  } catch {
    // Écriture impossible : non bloquant pour l'UX.
  }
}

type SortableDialogue = Pick<
  UnityDialogueMetadata,
  'filename' | 'title' | 'modified_time' | 'node_count' | 'reply_count'
>

/** Taille d'un dialogue pour les tris « plus longues / plus courtes » ; absente = `null`. */
export type DialogueSizeAccessor = (dialogue: SortableDialogue) => number | null | undefined

const byNodeCount: DialogueSizeAccessor = (dialogue) => dialogue.node_count

function byTitle(a: SortableDialogue, b: SortableDialogue): number {
  return getDialogueDisplayTitle(a).localeCompare(getDialogueDisplayTitle(b), 'fr')
}

/** Écart de dates de modification ; date illisible ou égale : départage par titre affiché. */
function byModified(a: SortableDialogue, b: SortableDialogue, newestFirst: boolean): number {
  const delta = newestFirst
    ? Date.parse(b.modified_time) - Date.parse(a.modified_time)
    : Date.parse(a.modified_time) - Date.parse(b.modified_time)
  return Number.isFinite(delta) && delta !== 0 ? delta : byTitle(a, b)
}

/**
 * Comparateur d'un tri : titre affiché, date de modification (départage par titre), ou
 * taille (`node_count` par défaut, absents en fin de liste, départage par nom de fichier).
 */
export function compareDialogueListEntries(
  sortType: PersistedDialogueListSortType,
  sizeOf: DialogueSizeAccessor = byNodeCount
): (a: SortableDialogue, b: SortableDialogue) => number {
  return (a, b) => {
    switch (sortType) {
      case 'name-asc':
        return getDialogueDisplayTitle(a).localeCompare(getDialogueDisplayTitle(b), 'fr', {
          sensitivity: 'base',
        })
      case 'name-desc':
        return getDialogueDisplayTitle(b).localeCompare(getDialogueDisplayTitle(a), 'fr', {
          sensitivity: 'base',
        })
      case 'date-asc':
        return byModified(a, b, false)
      case 'size-desc':
      case 'size-asc': {
        const aCount = sizeOf(a)
        const bCount = sizeOf(b)
        const aMissing = aCount == null
        const bMissing = bCount == null
        if (aMissing && bMissing) {
          return a.filename.localeCompare(b.filename, 'fr')
        }
        if (aMissing) return 1
        if (bMissing) return -1
        const delta = sortType === 'size-desc' ? bCount - aCount : aCount - bCount
        return delta !== 0 ? delta : a.filename.localeCompare(b.filename, 'fr')
      }
      case 'date-desc':
      default:
        return byModified(a, b, true)
    }
  }
}
