/**
 * Journal d'édition du dialogue ouvert (story 20.17, A12) : versions de chaque réplique, options
 * d'une réplique générée, provenance « généré », notes de relecture écartées.
 *
 * Chargé avec la scène (`load`, appelé par `useSceneWriteSlots`), il s'enregistre seul 800 ms après
 * la dernière modification, à `pagehide` (keepalive) et quand un autre dialogue s'ouvre. Sa
 * révision est la sienne : un 409 réunit les deux états (`mergeWithServer`) et relance une fois.
 * Lecture seule : jamais de `PUT` ; invité : ni lecture ni `PUT`. Journal illisible : la scène reste ouverte sans lui, le
 * tiroir Versions le dit et il se relit seul, de plus en plus lentement. Quitter la scène avant garde
 * ce qui s'y est ajouté : fusionné au retour, ou dès que le serveur répond (20.29).
 *
 * Ce fichier tient les versions et les notes ; `editJournal/` fait le reste : lecture (`loading`),
 * envoi (`saving`), copie des options tenues par `writeSlotStore` (`replies`), champs de réplique
 * ouverts (`lineFields`) et versions qu'un geste sur le texte ajoute (`lineVersions`).
 * Le nom `editJournal` le distingue du journal local de reprise (`utils/graphJournal.ts`, 20.28).
 */
import { useMemo } from 'react'
import { create } from 'zustand'
import type { EditJournalEntry, JournalDismissed } from '../types/editJournal'
import {
  appendDismissed,
  appendVersionAfter,
  followShownOption as followShown,
} from '../utils/editJournalModel'
import { sameJson } from '../utils/sameJson'
import { createJournalLoading } from './editJournal/loading'
import { variantsOf } from './editJournal/replies'
import { createJournalSaving, installJournalSafeguards } from './editJournal/saving'
import { createJournalRuntime, emptyJournal, type EditJournalState } from './editJournal/state'
import { useGraphStore } from './graphStore'
import { openDialogueId } from './utils/dialogueOrigin'
import { forgetLeftJournals } from './utils/editJournalServer'

const runtime = createJournalRuntime()

export const useEditJournalStore = create<EditJournalState>((set, get, store) => {
  const saving = createJournalSaving(store, runtime)
  const loading = createJournalLoading(store, runtime, saving)

  /** Applique `change` à l'entrée de la réplique, si le journal est celui de ce dialogue ; rend vrai si elle a changé. */
  const mutate = (
    dialogueId: string,
    nodeId: string,
    change: (entry: EditJournalEntry | undefined) => EditJournalEntry | undefined,
  ): boolean => {
    const state = get()
    if (state.dialogueId !== dialogueId || state.status === 'idle') return false
    const before = state.entries[nodeId]
    const after = change(before)
    if (!after || after === before) return false
    runtime.editSeq += 1
    set({ entries: { ...state.entries, [nodeId]: after } })
    saving.saveSoon()
    return true
  }

  return {
    ...emptyJournal,

    load: loading.load,
    retry: loading.retry,
    stopWriting: () => set({ canWrite: false }),

    recordVersion: (dialogueId, nodeId, version, options) => {
      mutate(dialogueId, nodeId, (entry) => appendVersionAfter(entry, version, options))
    },

    followShownOption: (dialogueId, nodeId, shown) => {
      mutate(dialogueId, nodeId, (entry) => followShown(entry, shown))
    },

    setReplyState: (dialogueId, nodeId, reply, provenance) => {
      const variants = variantsOf(reply)
      const hasChanged = mutate(dialogueId, nodeId, (entry) => {
        if (sameJson(entry?.variants, variants) && sameJson(entry?.provenance, provenance)) return entry
        const next: EditJournalEntry = { ...entry }
        if (variants) next.variants = variants
        else delete next.variants
        if (provenance) next.provenance = provenance
        else delete next.provenance
        return next
      })
      if (hasChanged) runtime.touched.add(nodeId)
    },

    dismiss: (dialogueId, item) => {
      mutate(dialogueId, item.nodeId, (entry) => appendDismissed(entry, item))
    },

    flush: saving.saveNow,

    reset: () => {
      runtime.loadSeq += 1
      runtime.cancelSave()
      runtime.editSeq = 0
      runtime.savedSeq = 0
      runtime.touched.clear()
      loading.forget()
      saving.forget()
      forgetLeftJournals()
      set({ ...emptyJournal })
    },
  }
})

installJournalSafeguards(useEditJournalStore, runtime)

/** Entrée du journal d'une réplique du dialogue ouvert. */
export function useEditJournalEntry(nodeId: string | null): EditJournalEntry | undefined {
  const dialogueId = useGraphStore((state) => openDialogueId(state))
  return useEditJournalStore((state) =>
    nodeId && state.dialogueId !== null && state.dialogueId === dialogueId ? state.entries[nodeId] : undefined,
  )
}

const NO_DISMISSED: JournalDismissed[] = []
const dismissedCache = new WeakMap<Record<string, EditJournalEntry>, JournalDismissed[]>()

/** Toutes les notes écartées d'un journal (une seule liste par état). */
function dismissedOf(entries: Record<string, EditJournalEntry>): JournalDismissed[] {
  const cached = dismissedCache.get(entries)
  if (cached) return cached
  const list = Object.values(entries).flatMap((entry) => entry.dismissed ?? [])
  const result = list.length === 0 ? NO_DISMISSED : list
  dismissedCache.set(entries, result)
  return result
}

/** Notes écartées du dialogue ouvert. */
export function useDismissedNotes(): JournalDismissed[] {
  const dialogueId = useGraphStore((state) => openDialogueId(state))
  const entries = useEditJournalStore((state) => (state.dialogueId === dialogueId ? state.entries : null))
  return useMemo(() => (entries ? dismissedOf(entries) : NO_DISMISSED), [entries])
}
