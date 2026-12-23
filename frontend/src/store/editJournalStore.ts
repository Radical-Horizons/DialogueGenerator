/**
 * Journal d'édition du dialogue ouvert (story 20.17, A12) : versions de chaque réplique, options
 * d'une réplique générée, provenance « généré », notes de relecture écartées.
 *
 * Chargé avec la scène (`load`, appelé par `useSceneWriteSlots`), il s'enregistre seul 800 ms après
 * la dernière modification, à `pagehide` (keepalive) et quand un autre dialogue s'ouvre. Sa
 * révision est la sienne : un 409 adopte l'état du serveur, fusionne (`mergeEditJournals`) et
 * relance une fois. Invité ou lecture seule : jamais de `PUT`. Journal illisible : la scène reste
 * ouverte sans lui, le tiroir Versions le dit et il se relit seul, de plus en plus lentement. Quitter
 * la scène avant garde ce qui s'y est ajouté : fusionné au retour, ou dès que le serveur répond (20.29).
 *
 * Options et provenance restent tenues par `writeSlotStore` ; ce store en garde une copie (abonnement
 * posé par `installEditJournalReplies`, appelé par `writeSlotStore.ts`) et les y remet au chargement.
 * Le nom `editJournal` le distingue du journal local de reprise (`utils/graphJournal.ts`, 20.28).
 */
import { useMemo } from 'react'
import { create } from 'zustand'
import { getEditJournal, putEditJournal, putEditJournalKeepalive } from '../api/editJournal'
import type {
  EditJournal,
  EditJournalEntry,
  JournalDismissed,
  JournalVariants,
} from '../types/editJournal'
import {
  appendDismissed,
  appendVersion,
  followShownOption as followShown,
  hasVersions,
  MAX_REPLY_OPTIONS,
  mergeEditJournals,
  readEditJournal,
  type NewJournalVersion,
  type ShownOption,
} from '../utils/editJournalModel'
import { useGraphStore } from './graphStore'
import { useReceivedTextsStore } from './receivedTexts'
import { openDialogueId } from './utils/dialogueOrigin'
import { commitNodeText } from '../components/scene/nodeTextField'
import type { GeneratedProvenance, ReplyOption, ReplyOptions } from './writeSlotStore'

/** Délai d'enregistrement après la dernière modification. */
export const EDIT_JOURNAL_SAVE_DELAY_MS = 800
/** Relectures automatiques après un échec : chacune attend plus longtemps, la dernière se répète. */
export const EDIT_JOURNAL_RETRY_DELAYS_MS = [2_000, 5_000, 15_000, 60_000]

export type EditJournalStatus = 'idle' | 'loading' | 'ready' | 'error'

interface EditJournalState {
  /** Document dont le journal est tenu (`documentId` du graphe). */
  dialogueId: string | null
  status: EditJournalStatus
  entries: Record<string, EditJournalEntry>
  revision: number
  /** Faux pour un invité ou en lecture seule : rien n'est écrit au serveur. */
  canWrite: boolean
  load: (dialogueId: string, options: { canWrite: boolean }) => Promise<void>
  /** Relit le journal après un échec (« RÉESSAYER »). */
  retry: () => Promise<void>
  /**
   * Ajoute une version à la réplique. `before` : texte d'avant, gardé comme « texte d'origine »
   * quand la réplique n'a encore aucune version (rien ne se perd).
   */
  recordVersion: (
    dialogueId: string,
    nodeId: string,
    version: NewJournalVersion,
    options?: { before?: string; restore?: boolean },
  ) => void
  /** La dernière version générée suit l'option affichée. */
  followShownOption: (dialogueId: string, nodeId: string, shown: ShownOption) => void
  /** Copie des options et de la provenance tenues par `writeSlotStore`. */
  setReplyState: (dialogueId: string, nodeId: string, reply: ReplyOptions | null, provenance: GeneratedProvenance | null) => void
  dismiss: (dialogueId: string, item: JournalDismissed) => void
  /** Enregistre tout de suite ce qui attend. */
  flush: () => Promise<void>
  reset: () => void
}

const initial = {
  dialogueId: null,
  status: 'idle' as EditJournalStatus,
  entries: {} as Record<string, EditJournalEntry>,
  revision: 1,
  canWrite: false,
}

/** Modifications locales faites / enregistrées : différents = quelque chose attend. */
let editSeq = 0
let savedSeq = 0
/** Répliques dont options ou provenance ont changé ici depuis le dernier enregistrement. */
const touchedState = new Set<string>()
let saveTimer: ReturnType<typeof setTimeout> | null = null
let loadSeq = 0
let inFlight: Promise<void> | null = null
let saveAgain = false

/** Store des options (`writeSlotStore`), posé par {@link installEditJournalReplies}. */
interface ReplyStoreLike {
  getState: () => { replies: Record<string, ReplyOptions>; generated: Record<string, GeneratedProvenance> }
  setState: (partial: { replies: Record<string, ReplyOptions>; generated: Record<string, GeneratedProvenance> }) => void
  subscribe: (
    listener: (
      state: { replies: Record<string, ReplyOptions>; generated: Record<string, GeneratedProvenance> },
      previous: { replies: Record<string, ReplyOptions>; generated: Record<string, GeneratedProvenance> },
    ) => void,
  ) => () => void
}

/** Journal quitté sans avoir pu être lu ou enregistré : ce que l'auteur y a ajouté. */
interface LeftJournal {
  entries: Record<string, EditJournalEntry>
  touched: Set<string>
  timer: ReturnType<typeof setTimeout> | null
}
const leftJournals = new Map<string, LeftJournal>()

const retryDelay = (attempt: number) =>
  EDIT_JOURNAL_RETRY_DELAYS_MS[Math.min(attempt, EDIT_JOURNAL_RETRY_DELAYS_MS.length - 1)]

/** Refus durable (droits, document absent) : relire ne changerait rien. */
function isWorthRetrying(error: unknown): boolean {
  const status = errorStatus(error)
  return status === undefined || status >= 500 || status === 408 || status === 429
}

function takeLeftJournal(dialogueId: string): LeftJournal | null {
  const left = leftJournals.get(dialogueId) ?? null
  if (left?.timer) clearTimeout(left.timer)
  leftJournals.delete(dialogueId)
  return left
}

function leaveJournal(dialogueId: string, entries: Record<string, EditJournalEntry>, touched: ReadonlySet<string>): void {
  const left: LeftJournal = { entries, touched: new Set(touched), timer: null }
  takeLeftJournal(dialogueId)
  leftJournals.set(dialogueId, left)
  void saveLeftJournal(dialogueId, left, 0)
}

/** Fusionne et enregistre un journal quitté ; réessaie tant que la scène n'est pas rouverte. */
async function saveLeftJournal(dialogueId: string, left: LeftJournal, attempt: number): Promise<void> {
  try {
    const response = await getEditJournal(dialogueId)
    if (leftJournals.get(dialogueId) !== left) return
    const merged = mergeEditJournals({ entries: left.entries }, readEditJournal(response.journal), left.touched)
    await putEditJournal(dialogueId, { journal: merged, revision: response.revision })
    if (leftJournals.get(dialogueId) === left) leftJournals.delete(dialogueId)
  } catch (error) {
    if (leftJournals.get(dialogueId) !== left) return
    console.warn('Journal d’édition quitté, non enregistré :', error)
    // Un 409 se rejoue comme une panne : la relecture prendra la nouvelle révision.
    if (!isWorthRetrying(error) && !conflictOf(error)) return
    left.timer = setTimeout(() => void saveLeftJournal(dialogueId, left, attempt + 1), retryDelay(attempt))
  }
}

let replyStore: ReplyStoreLike | null = null
let hydrating = false

/** Même clé que `generatedKey` de `writeSlotStore` (`dialogue|nœud`), vérifiée par test. */
export function editJournalReplyKey(dialogueId: string, nodeId: string): string {
  return `${dialogueId}|${nodeId}`
}

function errorStatus(error: unknown): number | undefined {
  return (error as { response?: { status?: number } })?.response?.status
}

function conflictOf(error: unknown): { journal: EditJournal; revision: number } | null {
  const response = (error as { response?: { status?: number; data?: { journal?: unknown; revision?: unknown } } })
    ?.response
  if (response?.status !== 409 || typeof response.data?.revision !== 'number') return null
  return { journal: readEditJournal(response.data.journal), revision: response.data.revision }
}

const variantsOf = (reply: ReplyOptions | null): JournalVariants | undefined =>
  reply && reply.options.length > 0 ? { source: reply.source, options: reply.options, shown: reply.shown } : undefined

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/** Journal d'un dialogue quitté : enregistré à part, avec une relance après un 409. */
async function saveDetached(
  dialogueId: string,
  entries: Record<string, EditJournalEntry>,
  revision: number,
  touched: ReadonlySet<string>,
): Promise<void> {
  try {
    await putEditJournal(dialogueId, { journal: { entries }, revision })
  } catch (error) {
    const conflict = conflictOf(error)
    if (!conflict) {
      console.warn('Journal d’édition non enregistré :', error)
      if (isWorthRetrying(error)) leaveJournal(dialogueId, entries, touched)
      return
    }
    const merged = mergeEditJournals({ entries }, conflict.journal, touched)
    try {
      await putEditJournal(dialogueId, { journal: merged, revision: conflict.revision })
    } catch (retryError) {
      console.warn('Journal d’édition non enregistré :', retryError)
      if (isWorthRetrying(retryError) || conflictOf(retryError)) leaveJournal(dialogueId, entries, touched)
    }
  }
}

const sameOption = (a: ReplyOption, b: ReplyOption) =>
  a.callId !== null && b.callId !== null ? a.callId === b.callId : a.line === b.line

/**
 * Options de la session et du journal réunies : une réplique rouverte avant la lecture du journal n'a
 * que son texte (`seed`) et ce qui est arrivé depuis. `null` : la session a déjà tout.
 */
function mergeReplyOptions(
  session: ReplyOptions,
  variants: JournalVariants,
): { options: ReplyOption[]; shown: number; overflow: ReplyOption[] } | null {
  // Un `seed` de même texte ne vaut pas l'option du journal : il n'a ni appel, ni coût, ni consigne.
  const missing = variants.options.some((option) => !session.options.some((known) => !known.seed && sameOption(known, option)))
  if (!missing || !session.options.some((option) => option.seed)) return null
  const extras = session.options.filter(
    (option) => !option.seed && !variants.options.some((known) => sameOption(known, option)),
  )
  const current = session.options[session.shown]
  const shownExtra = extras.indexOf(current)
  const room = Math.max(0, MAX_REPLY_OPTIONS - variants.options.length)
  // Celle qui est dans la réplique reste toujours une option.
  const kept = shownExtra >= room ? [...extras.slice(0, Math.max(0, room - 1)), current] : extras.slice(0, room)
  const options = [...variants.options, ...kept]
  const shown = shownExtra >= 0 ? options.indexOf(current) : Math.min(Math.max(0, Number(variants.shown) || 0), variants.options.length - 1)
  return { options, shown, overflow: extras.filter((option) => !kept.includes(option)) }
}

export const useEditJournalStore = create<EditJournalState>((set, get) => {
  let retryTimer: ReturnType<typeof setTimeout> | null = null
  let retryAttempt = 0
  const stopRetry = () => {
    if (retryTimer !== null) clearTimeout(retryTimer)
    retryTimer = null
  }
  const schedule = () => {
    const { canWrite, status } = get()
    if (!canWrite || status !== 'ready' || editSeq === savedSeq) return
    if (saveTimer !== null) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      saveTimer = null
      void save()
    }, EDIT_JOURNAL_SAVE_DELAY_MS)
  }

  const save = async (): Promise<void> => {
    if (inFlight) {
      saveAgain = true
      return inFlight
    }
    const run = async (retried: boolean): Promise<void> => {
      const { dialogueId, entries, revision, canWrite, status } = get()
      if (!dialogueId || !canWrite || status !== 'ready' || editSeq === savedSeq) return
      const seq = editSeq
      const myLoad = loadSeq
      try {
        const response = await putEditJournal(dialogueId, { journal: { entries }, revision })
        if (myLoad !== loadSeq) return
        savedSeq = seq
        if (seq === editSeq) touchedState.clear()
        set({ revision: response.revision })
      } catch (error) {
        if (myLoad !== loadSeq) return
        const conflict = conflictOf(error)
        if (conflict) {
          const merged = mergeEditJournals({ entries: get().entries }, conflict.journal, touchedState)
          set({ entries: merged.entries, revision: conflict.revision })
          if (!retried) await run(true)
          return
        }
        if (errorStatus(error) === 403) set({ canWrite: false })
        console.warn('Journal d’édition non enregistré :', error)
        // Pas de relance en boucle : la prochaine modification réessaiera.
        saveAgain = false
      }
    }
    inFlight = run(false).finally(() => {
      inFlight = null
      if (saveAgain) {
        saveAgain = false
        schedule()
      }
    })
    return inFlight
  }

  /** Applique `change` à l'entrée de la réplique, si le journal est celui de ce dialogue. */
  const mutate = (
    dialogueId: string,
    nodeId: string,
    change: (entry: EditJournalEntry | undefined) => EditJournalEntry,
    options: { state?: boolean } = {},
  ) => {
    const state = get()
    if (state.dialogueId !== dialogueId || state.status === 'idle') return
    const before = state.entries[nodeId]
    const after = change(before)
    if (after === before) return
    editSeq += 1
    if (options.state) touchedState.add(nodeId)
    set({ entries: { ...state.entries, [nodeId]: after } })
    if (inFlight) saveAgain = true
    else schedule()
  }

  /** Options et provenance du journal remises dans `writeSlotStore` (la session l'emporte). */
  const hydrateReplies = (dialogueId: string) => {
    if (!replyStore) return
    const graph = useGraphStore.getState()
    if (openDialogueId(graph) !== dialogueId) return
    const present = new Set(graph.nodes.map((node) => node.id))
    const current = replyStore.getState()
    const replies = { ...current.replies }
    const generated = { ...current.generated }
    let changed = false
    for (const [nodeId, entry] of Object.entries(get().entries)) {
      if (!present.has(nodeId)) continue
      const key = editJournalReplyKey(dialogueId, nodeId)
      const variants = entry.variants
      const session = replies[key]
      // Une réplique rouverte pour une variante en cours n'a que son texte (`seed`) : le journal l'emporte.
      const sessionSeedOnly = Boolean(session) && session.options.every((option) => option.seed)
      const merged = session && !sessionSeedOnly && variants && Array.isArray(variants.options) ? mergeReplyOptions(session, variants) : null
      if (merged) {
        replies[key] = { ...session, source: variants?.source ?? session.source, options: merged.options, shown: merged.shown }
        for (const option of merged.overflow) {
          useReceivedTextsStore.getState().keep({
            id: option.callId ?? `${key}|${option.line}`,
            dialogueId,
            reason: 'full',
            speaker: session.source.speaker,
            title: option.title,
            line: option.line,
            choices: option.choices.map((choice) => (typeof choice.text === 'string' ? choice.text : '')),
            costUsd: option.costUsd,
          })
        }
        changed = true
      }
      if (variants && (!session || sessionSeedOnly) && Array.isArray(variants.options) && variants.options.length > 0) {
        const shown = Math.min(Math.max(0, Number(variants.shown) || 0), variants.options.length - 1)
        replies[key] = { dialogueId, nodeId, source: variants.source, options: variants.options, shown, folded: false }
        changed = true
      }
      if (entry.provenance && !generated[key]) {
        generated[key] = entry.provenance
        changed = true
      }
    }
    if (changed) {
      hydrating = true
      try {
        replyStore.setState({ replies, generated })
      } finally {
        hydrating = false
      }
    }
    // Ce que la session tient pour ce dialogue (variante arrivée dialogue fermé) entre au journal.
    const after = replyStore.getState()
    const prefix = `${dialogueId}|`
    const keys = new Set([...Object.keys(after.replies), ...Object.keys(after.generated)])
    for (const key of keys) {
      if (!key.startsWith(prefix)) continue
      const nodeId = key.slice(prefix.length)
      get().setReplyState(dialogueId, nodeId, after.replies[key] ?? null, after.generated[key] ?? null)
    }
  }

  return {
    ...initial,

    load: async (dialogueId, { canWrite }) => {
      const previous = get()
      if (previous.dialogueId === dialogueId && (previous.status === 'loading' || previous.status === 'ready')) {
        if (previous.canWrite !== canWrite) set({ canWrite })
        if (canWrite) schedule()
        return
      }
      stopRetry()
      let left: LeftJournal | null = null
      if (previous.dialogueId !== dialogueId) {
        if (saveTimer !== null) clearTimeout(saveTimer)
        saveTimer = null
        if (previous.dialogueId && previous.canWrite && editSeq !== savedSeq) {
          const touched = new Set(touchedState)
          if (previous.status === 'ready') void saveDetached(previous.dialogueId, previous.entries, previous.revision, touched)
          else leaveJournal(previous.dialogueId, previous.entries, touched)
        }
        retryAttempt = 0
        left = takeLeftJournal(dialogueId)
        editSeq = left ? 1 : 0
        savedSeq = 0
        touchedState.clear()
        for (const nodeId of left?.touched ?? []) touchedState.add(nodeId)
      }
      const seq = ++loadSeq
      set({
        dialogueId,
        status: 'loading',
        canWrite,
        entries: previous.dialogueId === dialogueId ? previous.entries : (left?.entries ?? {}),
        revision: previous.dialogueId === dialogueId ? previous.revision : 1,
      })
      try {
        const response = await getEditJournal(dialogueId)
        if (seq !== loadSeq) return
        const server = readEditJournal(response.journal)
        // Écrit pendant le chargement (génération arrivée, retouche) : fusionné, jamais écrasé.
        const entries =
          editSeq !== savedSeq ? mergeEditJournals({ entries: get().entries }, server, touchedState).entries : server.entries
        retryAttempt = 0
        set({ status: 'ready', entries, revision: response.revision })
        hydrateReplies(dialogueId)
        schedule()
      } catch (error) {
        if (seq !== loadSeq) return
        console.warn('Journal d’édition illisible :', error)
        set({ status: 'error' })
        if (!isWorthRetrying(error)) return
        retryTimer = setTimeout(() => {
          retryTimer = null
          void get().retry()
        }, retryDelay(retryAttempt))
        retryAttempt += 1
      }
    },

    retry: async () => {
      const { dialogueId, canWrite, status } = get()
      if (!dialogueId || status !== 'error') return
      await get().load(dialogueId, { canWrite })
    },

    recordVersion: (dialogueId, nodeId, version, options = {}) => {
      mutate(dialogueId, nodeId, (entry) => {
        let base = entry
        const before = options.before
        if (!hasVersions(base) && typeof before === 'string' && before.trim() && before !== version.text) {
          base = appendVersion(base, { by: 'auteur', kind: 'originale', text: before })
        } else if (options.restore && typeof before === 'string' && before.trim() && before !== version.text) {
          // Texte courant jamais consigné (undo, frappe hors journal) : gardé avant d'être remplacé.
          const last = base?.versions?.[base.versions.length - 1]
          if (last && last.text !== before) base = appendVersion(base, { by: 'auteur', kind: 'retouchee', text: before })
        }
        // Une restauration est toujours une version, même vers le texte de la dernière.
        return appendVersion(base, version, undefined, { allowRepeat: options.restore })
      })
    },

    followShownOption: (dialogueId, nodeId, shown) => {
      mutate(dialogueId, nodeId, (entry) => followShown(entry, shown))
    },

    setReplyState: (dialogueId, nodeId, reply, provenance) => {
      mutate(
        dialogueId,
        nodeId,
        (entry) => {
          const variants = variantsOf(reply)
          const base = entry ?? {}
          if (sameJson(base.variants, variants) && sameJson(base.provenance, provenance)) return entry as EditJournalEntry
          const next: EditJournalEntry = { ...base }
          if (variants) next.variants = variants
          else delete next.variants
          if (provenance) next.provenance = provenance
          else delete next.provenance
          return next
        },
        { state: true },
      )
    },

    dismiss: (dialogueId, item) => {
      mutate(dialogueId, item.nodeId, (entry) => appendDismissed(entry, item))
    },

    flush: async () => {
      if (saveTimer !== null) clearTimeout(saveTimer)
      saveTimer = null
      await save()
    },

    reset: () => {
      loadSeq += 1
      stopRetry()
      retryAttempt = 0
      for (const dialogueId of [...leftJournals.keys()]) takeLeftJournal(dialogueId)
      if (saveTimer !== null) clearTimeout(saveTimer)
      saveTimer = null
      editSeq = 0
      savedSeq = 0
      touchedState.clear()
      inFlight = null
      saveAgain = false
      set({ ...initial })
    },
  }
})

/**
 * Copie options et provenance de `writeSlotStore` dans le journal du dialogue ouvert, à chaque
 * changement. Appelé une fois par `writeSlotStore.ts` (le store lui est passé : pas d'import circulaire).
 */
export function installEditJournalReplies(store: ReplyStoreLike): () => void {
  replyStore = store
  return store.subscribe((state, previous) => {
    if (hydrating) return
    if (state.replies === previous.replies && state.generated === previous.generated) return
    const journal = useEditJournalStore.getState()
    const dialogueId = journal.dialogueId
    if (!dialogueId) return
    const prefix = `${dialogueId}|`
    const keys = new Set([
      ...Object.keys(state.replies),
      ...Object.keys(previous.replies),
      ...Object.keys(state.generated),
      ...Object.keys(previous.generated),
    ])
    for (const key of keys) {
      if (!key.startsWith(prefix)) continue
      if (state.replies[key] === previous.replies[key] && state.generated[key] === previous.generated[key]) continue
      journal.setReplyState(dialogueId, key.slice(prefix.length), state.replies[key] ?? null, state.generated[key] ?? null)
    }
  })
}

// Onglet masqué : ce qui attend part tout de suite, la page est encore vivante.
// Page quittée : en keepalive (axios serait annulé), mais seulement si le document n'a rien à
// enregistrer — le quota keepalive (64 Kio, partagé) lui revient : un historique perdu vaut
// mieux qu'une réplique perdue.
if (typeof window !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void useEditJournalStore.getState().flush()
  })
  window.addEventListener('pagehide', () => {
    const { dialogueId, entries, revision, canWrite, status } = useEditJournalStore.getState()
    if (!dialogueId || !canWrite || status !== 'ready' || editSeq === savedSeq) return
    if (useGraphStore.getState().hasUnsavedChanges) return
    if (saveTimer !== null) clearTimeout(saveTimer)
    saveTimer = null
    const body = { journal: { entries }, revision }
    void putEditJournalKeepalive(dialogueId, body)
      .then((response) => (response ? undefined : putEditJournal(dialogueId, body)))
      .catch(() => {})
  })
}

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
export function dismissedOf(entries: Record<string, EditJournalEntry>): JournalDismissed[] {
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

/** Texte de la réplique dans le graphe ouvert, `null` si le nœud n'y est pas. */
function currentLine(nodeId: string): string | null {
  const node = useGraphStore.getState().nodes.find((n) => n.id === nodeId)
  const line = (node?.data as { line?: unknown } | undefined)?.line
  return node ? (typeof line === 'string' ? line : '') : null
}

/** Champs de réplique ouverts : texte et dialogue à l'ouverture, par nœud. */
const lineEdits = new Map<string, { dialogueId: string; text: string }>()

/**
 * Ouverture du champ de la réplique : son texte de départ fait foi pour la retouche consignée à la
 * sortie, et pour une réécriture CTRL+K acceptée pendant la saisie (jamais le texte à moitié tapé).
 */
export function beginLineEdit(nodeId: string): void {
  const graph = useGraphStore.getState()
  const dialogueId = openDialogueId(graph)
  const text = currentLine(nodeId)
  if (dialogueId && text !== null) lineEdits.set(nodeId, { dialogueId, text })
}

/** Sortie du champ : une version « Retouchée » si le texte a changé, dans le dialogue d'ouverture. */
export function endLineEdit(nodeId: string): void {
  const start = lineEdits.get(nodeId)
  if (!start) return
  lineEdits.delete(nodeId)
  recordLineRetouche(nodeId, start.text, { dialogueId: start.dialogueId })
}

/** Texte de la réplique à l'ouverture de son champ, s'il est ouvert dans le dialogue affiché. */
export function lineEditStartText(nodeId: string): string | null {
  const start = lineEdits.get(nodeId)
  if (!start || start.dialogueId !== openDialogueId(useGraphStore.getState())) return null
  return start.text
}

/**
 * Retouche de la réplique (sortie du champ, réécriture acceptée) : une version « Retouchée » si le
 * texte n'est plus `before` ; rien sinon, ni si la dernière version a déjà ce texte.
 */
export function recordLineRetouche(
  nodeId: string,
  before: string,
  options: { rewrite?: boolean; dialogueId?: string } = {},
): void {
  const dialogueId = openDialogueId(useGraphStore.getState())
  if (options.dialogueId && options.dialogueId !== dialogueId) return
  const text = currentLine(nodeId)
  if (!dialogueId || text === null || text === before) return
  useEditJournalStore.getState().recordVersion(
    dialogueId,
    nodeId,
    { by: 'auteur', kind: 'retouchee', ...(options.rewrite ? { rewrite: true as const } : {}), text },
    { before },
  )
}

/**
 * Restaure une version : la réplique reprend son texte en une seule étape d'undo, et une version
 * « Restaurée » (depuis l'heure de la source) s'ajoute ; aucune version n'est retirée.
 */
export function restoreLineVersion(nodeId: string, source: { text: string; at: string }): boolean {
  const graph = useGraphStore.getState()
  const dialogueId = openDialogueId(graph)
  const before = currentLine(nodeId)
  if (!dialogueId || before === null || before === source.text) return false
  graph.endFieldEditBurst()
  graph.runAsSingleUndoStep(() => commitNodeText(nodeId, 'line', source.text))
  useGraphStore.getState().endFieldEditBurst()
  useEditJournalStore.getState().recordVersion(
    dialogueId,
    nodeId,
    { by: 'auteur', kind: 'restauree', ...(source.at ? { restoredFrom: source.at } : {}), text: source.text },
    { before, restore: true },
  )
  return true
}
