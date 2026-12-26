/**
 * Emplacement à écrire (story 20.11 lot B) : consigne, génération diffusée et provenance « généré »,
 * le temps de la session. Le Script et le Graphe montrent le même emplacement : son état vit ici, pas
 * dans un composant, et une génération continue quand on change de vue ou qu'on quitte la scène.
 *
 * Un emplacement = `dialogue|parent|réponse|issue`. Rien n'est écrit dans le document hors de la
 * réplique créée : ni consigne, ni brouillon, ni teinte. Options d'une réplique générée : par
 * `dialogue|nœud`, en mémoire de session.
 *
 * Ce fichier réunit les modules de `writeSlot/`, chacun chargé d'une chose : départs (`launches`),
 * jobs et reprise (`jobs`, `jobStream`), pose d'un texte payé (`placement`), options d'une réplique
 * (`replyOptions`, `optionGestures`), annulation (`optionHistory`), copies de reprise (`persistence`).
 */
import { create } from 'zustand'
import type { SceneLotSlotRef } from '../api/sceneLots'
import { installEditJournalReplies } from './editJournalStore'
import { useGraphStore } from './graphStore'
import { registerReplyOptionsHistory } from './slices/undoSlice'
import { openDialogueId } from './utils/dialogueOrigin'
import { refreshBudget } from './writeSlot/budget'
import { createJobs } from './writeSlot/jobs'
import { busySlotRefs as busyRefs, createLaunches } from './writeSlot/launches'
import {
  generatedKey,
  holdsText,
  type GeneratedProvenance,
  type ReplyOptions,
  type WriteSlotGeneration,
} from './writeSlot/model'
import { createOptionGestures } from './writeSlot/optionGestures'
import { createOptionHistory } from './writeSlot/optionHistory'
import { persistSlots, readPersistedInstructions } from './writeSlot/persistence'
import { createPlacement } from './writeSlot/placement'
import { createReplyOptions } from './writeSlot/replyOptions'
import { createSlotRuntime, type LotSlotGuard } from './writeSlot/runtime'
import { emptySlots, omitKey, type WriteSlotState } from './writeSlot/state'

export {
  ACTIVE_STATUSES,
  generatedCostLabel,
  generatedKey,
  intentionForNode,
  OPENING_DEFAULT_INSTRUCTION,
  openingSlotKey,
  SLOT_BUSY_MESSAGE,
  TARGET_CHANGED_MESSAGE,
  variantKey,
  writeSlotKey,
} from './writeSlot/model'
export type {
  GeneratedProvenance,
  LotArrival,
  LotArrivalOutcome,
  RedoOptions,
  ReplyContent,
  ReplyOption,
  ReplyOptions,
  ReplySource,
  SlotIdentity,
  WriteSlotGeneration,
  WriteSlotTarget,
} from './writeSlot/model'
export {
  firstOpenTarget,
  freeOutcomesOf,
  isGroupTarget,
  resolveTargetIndex,
  slotChildPosition,
  sourceOfNode,
  toWriteTarget,
} from './writeSlot/targets'
export { buildOpeningRequest } from './writeSlot/openingRequest'

export { MAX_REPLY_OPTIONS } from '../utils/editJournalModel'
export { WRITE_SLOT_RECONNECT_GRACE_MS } from './writeSlot/jobStream'
export { CONNECTION_LOST_MESSAGE } from './writeSlot/jobs'

const runtime = createSlotRuntime()

export const useWriteSlotStore = create<WriteSlotState>((set, _get, store) => {
  const replyOptions = createReplyOptions(store)
  const placement = createPlacement(store, runtime, replyOptions)
  const { launch, reopen, ...jobs } = createJobs(store, runtime, replyOptions, placement)
  const { gestures, startVariant } = createOptionGestures(store, replyOptions, { launch, discard: jobs.discard })
  return {
    ...emptySlots(),
    instructions: readPersistedInstructions(),

    setInstructions: (key, text) =>
      set((state) => ({
        instructions: { ...state.instructions, [key]: text },
        blocked: omitKey(state.blocked, key),
      })),
    openGraphSlot: (target) => {
      const dialogueId = openDialogueId(useGraphStore.getState())
      if (dialogueId) set({ graphSlot: { dialogueId, target } })
    },
    closeGraphSlot: () => set({ graphSlot: null }),
    refreshBudget: () => refreshBudget(store, runtime),

    ...createLaunches(store, runtime, { launch, reopen }, startVariant),
    ...jobs,
    ...gestures,
    settleWaiting: placement.settleWaiting,
    applyLotArrival: placement.applyLotArrival,

    reset: () => {
      runtime.reset()
      set(emptySlots())
    },
  }
})

/** Posé par `sceneLotStore`, qui importe ce module : pas d'import circulaire. */
export function registerLotSlotGuard(guard: LotSlotGuard): void {
  runtime.lotGuard = guard
}

/** Suites du dialogue en génération, ou dont le texte reçu attend : un lot ne les refait pas. */
export const busySlotRefs = (dialogueId: string): SceneLotSlotRef[] => busyRefs(useWriteSlotStore, runtime, dialogueId)

const optionHistory = createOptionHistory(useWriteSlotStore)
registerReplyOptionsHistory(optionHistory)
export const { followShownTexts, renameMechanicInOptions } = optionHistory

useWriteSlotStore.subscribe(persistSlots)

// Une retouche de la scène peut déplacer ou retirer la réponse qu'un texte reçu attend.
useGraphStore.subscribe((state, previous) => {
  if (
    state.nodes !== previous.nodes &&
    state.nodes.length > 0 &&
    state.activeLoadSeq === previous.activeLoadSeq &&
    openDialogueId(state) === openDialogueId(previous) &&
    Object.values(useWriteSlotStore.getState().generations).some(holdsText)
  ) {
    useWriteSlotStore.getState().settleWaiting()
  }
})

/** Génération de cet emplacement dans le dialogue ouvert. */
export function useWriteSlotGeneration(key: string | null): WriteSlotGeneration | null {
  return useWriteSlotStore((state) => (key ? state.generations[key] ?? null : null))
}

/** Provenance « généré » d'une réplique du dialogue ouvert. */
export function useGeneratedProvenance(nodeId: string): GeneratedProvenance | null {
  const dialogueId = useGraphStore((state) => openDialogueId(state))
  return useWriteSlotStore((state) => (dialogueId ? state.generated[generatedKey(dialogueId, nodeId)] ?? null : null))
}

/**
 * Options de cette réplique dans le dialogue ouvert ; rien pour une réplique absente du graphe
 * (CTRL+Z après les options : la réplique et ses options disparaissent ensemble).
 */
export function useReplyOptions(nodeId: string): ReplyOptions | null {
  const dialogueId = useGraphStore((state) => openDialogueId(state))
  const reply = useWriteSlotStore((state) => (dialogueId ? state.replies[generatedKey(dialogueId, nodeId)] ?? null : null))
  // Parcours des nœuds seulement pour une réplique qui a des options : chaque carte s'abonne.
  const present = useGraphStore((state) => (reply ? state.nodes.some((node) => node.id === nodeId) : false))
  return present ? reply : null
}

// Options et provenance du dialogue ouvert recopiées dans son journal d'édition (20.17).
installEditJournalReplies(useWriteSlotStore)
