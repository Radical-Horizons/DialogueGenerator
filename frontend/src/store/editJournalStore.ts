/**
 * Journal d'édition du dialogue ouvert (story 20.17, A12) : versions de chaque réplique, options
 * d'une réplique générée, provenance « généré », notes de relecture écartées.
 *
 * Chargé avec la scène (`load`, appelé par `useSceneWriteSlots`), il s'enregistre seul 800 ms après
 * la dernière modification, à `pagehide` (keepalive) et quand un autre dialogue s'ouvre. Sa
 * révision est la sienne : un 409 réunit les deux états (`mergeWithServer`) et relance une fois.
 * Invité ou lecture seule : jamais de `PUT`. Journal illisible : la scène reste ouverte sans lui, le
 * tiroir Versions le dit et il se relit seul, de plus en plus lentement. Quitter la scène avant garde
 * ce qui s'y est ajouté : fusionné au retour, ou dès que le serveur répond (20.29).
 *
 * Options et provenance restent tenues par `writeSlotStore` ; ce store en garde une copie (abonnement
 * posé par `installEditJournalReplies`, appelé par `writeSlotStore.ts`) et les y remet au chargement.
 * Le nom `editJournal` le distingue du journal local de reprise (`utils/graphJournal.ts`, 20.28).
 */
import { useMemo } from 'react'
import { create, type StoreApi } from 'zustand'
import { getEditJournal, putEditJournal, putEditJournalKeepalive } from '../api/editJournal'
import type { EditJournalEntry, JournalDismissed, JournalVariants } from '../types/editJournal'
import {
  appendDismissed,
  appendVersion,
  followShownOption as followShown,
  hasVersions,
  uniteVariants,
  type NewJournalVersion,
  type ShownOption,
} from '../utils/editJournalModel'
import { useGraphStore, type GraphState } from './graphStore'
import { useGraphViewStore } from './graphViewStore'
import { keepDisplacedOptions } from './receivedTexts'
import { openDialogueId } from './utils/dialogueOrigin'
import {
  conflictOf,
  errorStatus,
  forgetLeftJournals,
  isWorthRetrying,
  journalOf,
  leaveJournal,
  mergeWithServer,
  retryDelay,
  saveDetached,
  takeLeftJournal,
  type LeftJournal,
  type LocalJournal,
} from './utils/editJournalServer'
import { commitNodeText } from './utils/nodeTextField'
import type { GeneratedProvenance, ReplyOptions } from './writeSlot/model'
import type { WriteSlotState } from './writeSlot/state'

/** Délai d'enregistrement après la dernière modification. */
export const EDIT_JOURNAL_SAVE_DELAY_MS = 800

export type EditJournalStatus = 'idle' | 'loading' | 'ready' | 'error'

interface EditJournalState extends LocalJournal {
  /** Document dont le journal est tenu (`documentId` du graphe). */
  dialogueId: string | null
  status: EditJournalStatus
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
  acknowledged: {} as Record<string, EditJournalEntry>,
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

/** Options relues face au texte de leur réplique (`writeSlot/optionHistory.ts`). */
interface ReplyHistory {
  followReopened: () => void
  followReceived: (nodeIds: readonly string[]) => void
}

/** Store des options (`writeSlotStore`), posé par {@link installEditJournalReplies}. */
let replyStore: StoreApi<WriteSlotState> | null = null
let replyHistory: ReplyHistory | null = null
let hydrating = false

/** Même clé que `generatedKey` de `writeSlotStore` (`dialogue|nœud`), vérifiée par test. */
export function editJournalReplyKey(dialogueId: string, nodeId: string): string {
  return `${dialogueId}|${nodeId}`
}

const variantsOf = (reply: ReplyOptions | null): JournalVariants | undefined =>
  reply && reply.options.length > 0 ? { source: reply.source, options: reply.options, shown: reply.shown } : undefined

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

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
        set({ revision: response.revision, acknowledged: entries })
      } catch (error) {
        if (myLoad !== loadSeq) return
        const conflict = conflictOf(error)
        if (conflict) {
          set(mergeWithServer(dialogueId, get(), conflict, touchedState))
          // Sinon la prochaine option d'ici effacerait du journal celles de l'autre appareil.
          replyHistory?.followReceived(readReplies(dialogueId))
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

  /** Options et provenance du journal réunies à celles de la séance ; rend les répliques dont l'option affichée en vient. */
  const readReplies = (dialogueId: string): string[] => {
    const graph = useGraphStore.getState()
    if (!replyStore || openDialogueId(graph) !== dialogueId) return []
    const present = new Set(graph.nodes.map((node) => node.id))
    const current = replyStore.getState()
    const replies = { ...current.replies }
    const generated = { ...current.generated }
    const received: string[] = []
    for (const [nodeId, { variants, provenance }] of Object.entries(get().entries)) {
      if (!present.has(nodeId)) continue
      const key = editJournalReplyKey(dialogueId, nodeId)
      const session = variantsOf(replies[key] ?? null)
      if (variants) {
        const { variants: united, displaced, isShownTheirs } = session
          ? uniteVariants(session, variants)
          : { variants, displaced: [], isShownTheirs: true }
        replies[key] = { dialogueId, nodeId, folded: replies[key]?.folded ?? false, ...united }
        keepDisplacedOptions(dialogueId, displaced.map((option) => ({ nodeId, speaker: united.source.speaker, option })))
        if (isShownTheirs) received.push(nodeId)
      }
      if (provenance) {
        const held = generated[key]
        generated[key] = held ? { ...held, costUsd: held.costUsd ?? provenance.costUsd } : provenance
      }
    }
    hydrating = true
    try {
      replyStore.setState({ replies, generated })
    } finally {
      hydrating = false
    }
    return received
  }

  /** Journal lu : ses options rejoignent la séance, qui rend au journal ce qu'il n'a pas. */
  const hydrateReplies = (dialogueId: string) => {
    readReplies(dialogueId)
    if (!replyStore) return
    // En lecture seule, la scène se montre comme elle est : rien n'y sera écrasé.
    if (get().canWrite) replyHistory?.followReopened()
    // Ce que la session tient pour ce dialogue (variante arrivée dialogue fermé) entre au journal.
    const { replies, generated } = replyStore.getState()
    const prefix = `${dialogueId}|`
    for (const key of new Set([...Object.keys(replies), ...Object.keys(generated)])) {
      if (!key.startsWith(prefix)) continue
      get().setReplyState(dialogueId, key.slice(prefix.length), replies[key] ?? null, generated[key] ?? null)
    }
  }

  return {
    ...initial,

    load: async (dialogueId, { canWrite }) => {
      const previous = get()
      const isOpen = previous.dialogueId === dialogueId && (previous.status === 'loading' || previous.status === 'ready')
      // Droit d'écrire obtenu (connexion) : un invité a lu un journal sans ses coûts, il se relit.
      if (isOpen && (previous.canWrite || !canWrite)) {
        set({ canWrite })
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
          if (previous.status === 'ready') void saveDetached(previous.dialogueId, previous, touched)
          else leaveJournal(previous.dialogueId, previous, touched)
        }
        retryAttempt = 0
        left = takeLeftJournal(dialogueId)
        editSeq = left ? 1 : 0
        savedSeq = 0
        touchedState.clear()
        for (const nodeId of left?.touched ?? []) touchedState.add(nodeId)
      }
      const seq = ++loadSeq
      const { entries, revision, acknowledged } = previous.dialogueId === dialogueId ? previous : (left ?? initial)
      set({ dialogueId, status: 'loading', canWrite, entries, revision, acknowledged })
      try {
        const response = await getEditJournal(dialogueId)
        if (seq !== loadSeq) return
        // Écrit pendant le chargement (génération arrivée, retouche) : fusionné, jamais écrasé.
        const journal =
          editSeq !== savedSeq ? mergeWithServer(dialogueId, get(), response, touchedState) : journalOf(response)
        retryAttempt = 0
        set({ status: 'ready', ...journal })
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
      forgetLeftJournals()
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
 * changement. Appelé une fois par `writeSlotStore.ts` (le store lui est passé : pas d'import
 * circulaire). `history` : les options relues suivent le texte de leur réplique.
 */
export function installEditJournalReplies(store: StoreApi<WriteSlotState>, history: ReplyHistory): () => void {
  replyStore = store
  replyHistory = history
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

// Scène gardée entière face à une sauvegarde : son journal y a reculé aussi, celui d'ici repart.
useGraphStore.subscribe((state, previous) => {
  if (state.pendingVersionOrigins === previous.pendingVersionOrigins) return
  const journal = useEditJournalStore.getState()
  const isRecovery = ({ pendingVersionOrigins }: GraphState) =>
    pendingVersionOrigins[journal.dialogueId ?? '']?.origin === 'recovery'
  if (!isRecovery(state) || isRecovery(previous)) return
  editSeq += 1
  void journal.flush()
})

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

/** Champs de réplique ouverts, par nœud : texte et dialogue à l'ouverture, puis texte rendu depuis à l'option. */
const lineEdits = new Map<string, { dialogueId: string; text: string; kept?: string }>()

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

/** Champ ouvert : le dernier texte de l'auteur que l'option affichée porte, `null` sinon. */
export function lineEditKeptText(nodeId: string): string | null {
  const start = lineEditStartText(nodeId)
  return start === null ? null : (lineEdits.get(nodeId)?.kept ?? start)
}

/** Texte écrit par l'auteur dans l'option affichée : elle le porte, une réouverture la reconnaît. */
function retouchShownOption(dialogueId: string, nodeId: string, line: string): void {
  const state = replyStore?.getState()
  const key = editJournalReplyKey(dialogueId, nodeId)
  const reply = state?.replies[key]
  if (!replyStore || !state || !reply) return
  const options = reply.options.map((option, rank) =>
    rank === reply.shown ? { ...option, line, elsewhere: undefined } : option,
  )
  replyStore.setState({ replies: { ...state.replies, [key]: { ...reply, options } } })
  const edit = lineEdits.get(nodeId)
  if (edit) edit.kept = line
}

// Document enregistré champ encore ouvert, ou texte rendu par CTRL+Z : le journal suit, sinon la page
// rechargée prendrait ce texte pour celui d'un autre appareil. Pas avant la lecture du journal, qui
// remet d'abord chaque option en face de son texte.
useGraphViewStore.subscribe(({ documentSaved }, previous) => {
  const { dialogueId, status } = useEditJournalStore.getState()
  if (documentSaved === previous.documentSaved || !dialogueId || status !== 'ready') return
  if (!replyStore || openDialogueId(useGraphStore.getState()) !== dialogueId) return
  for (const { dialogueId: owner, nodeId, options, shown } of Object.values(replyStore.getState().replies)) {
    const line = owner === dialogueId ? currentLine(nodeId) : null
    if (line !== null && line !== options[shown].line) retouchShownOption(dialogueId, nodeId, line)
  }
})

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
  retouchShownOption(dialogueId, nodeId, text)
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
  retouchShownOption(dialogueId, nodeId, source.text)
  return true
}
