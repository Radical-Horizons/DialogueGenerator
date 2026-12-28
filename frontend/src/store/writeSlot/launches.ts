/**
 * Départ d'une génération depuis un emplacement : suite d'une réponse, « 4 ISSUES » d'une réponse
 * testée, première réplique d'une scène vide, « Réessayer ». Une suite n'est jamais payée deux fois :
 * chaque départ vérifie d'abord que ni un lot ni un autre emplacement ne l'écrit.
 */
import type { SceneLotSlotRef } from '../../api/sceneLots'
import type { TestOutcomeHandle } from '../../utils/graphEdgeBuilders'
import { GRAPH_DEFAULT_REPLY_INSTRUCTION } from '../../utils/sceneSheet'
import { OPENING_NODE_ID } from '../../utils/scriptPath'
import { choiceKeyOf } from '../../utils/stableChoiceId'
import { useGraphStore } from '../graphStore'
import type { GraphState } from '../types/graphState'
import { captureDialogueOrigin, openDialogueId } from '../utils/dialogueOrigin'
import { isSceneReadOnly } from '../utils/sceneAccess'
import { announceRefusal, announceStart } from './announcements'
import type { Jobs, LaunchFields, LaunchScene } from './jobs'
import {
  ACTIVE_STATUSES,
  holdsText,
  LOT_READING_MESSAGE,
  lostStream,
  OPENING_DEFAULT_INSTRUCTION,
  openingSlotKey,
  SLOT_BUSY_MESSAGE,
  TARGET_CHANGED_MESSAGE,
  writeSlotKey,
  type SlotIdentity,
  type WriteSlotTarget,
} from './model'
import type { OptionGestures } from './optionGestures'
import { persistedJobOf } from './persistence'
import type { SlotRuntime } from './runtime'
import { blockSlot, dropKey, isGraphSlot, omitKey, type SlotStore, type WriteSlotActions } from './state'
import { choicesOf, freeOutcomesOf, isGroupTarget, resolveTargetIndex, slotRef } from './targets'

/** Suites du dialogue en génération, ou dont le texte reçu attend : un lot ne les refait pas. */
export function busySlotRefs(store: SlotStore, runtime: SlotRuntime, dialogueId: string): SceneLotSlotRef[] {
  const refs = Object.values(store.getState().generations)
    .filter(
      (generation) =>
        generation.kind === 'continuation' &&
        generation.dialogueId === dialogueId &&
        generation.choiceKey !== null &&
        (ACTIVE_STATUSES.has(generation.status) || holdsText(generation)),
    )
    .map(({ target, choiceKey }) => slotRef(target.parentNodeId, choiceKey as string, target.outcome))
  const known = new Set(refs.map((ref) => JSON.stringify(ref)))
  // « 4 ISSUES » dont le premier job se crée : les suivantes vont partir.
  for (const group of runtime.startingGroups.values()) {
    if (group.dialogueId !== dialogueId) continue
    for (const outcome of group.outcomes) {
      const ref = slotRef(group.parentNodeId, group.choiceKey, outcome)
      if (!known.has(JSON.stringify(ref))) refs.push(ref)
    }
  }
  return refs
}

const continuation = (
  dialogueId: string,
  target: WriteSlotTarget,
  choiceKey: string | null,
  written: string,
): LaunchFields => ({
  kind: 'continuation',
  opening: false,
  choiceKey,
  nodeId: null,
  replaceIndex: null,
  dialogueId,
  target,
  instructions: written || GRAPH_DEFAULT_REPLY_INSTRUCTION,
})

export function createLaunches(
  store: SlotStore,
  runtime: SlotRuntime,
  jobs: Pick<Jobs, 'launch' | 'reopen'>,
  startVariant: OptionGestures['startVariant'],
) {
  /** Refus avant tout appel : dit dans l'emplacement et annoncé. */
  const refuse = (key: string, reason: string): void => {
    blockSlot(store, key, reason)
    announceRefusal(reason)
  }

  const writtenAt = (key: string): string => (store.getState().instructions[key] ?? '').trim()

  /**
   * Pourquoi cette suite ne peut pas partir seule : le lot va l'écrire, ou elle est déjà en
   * génération (ou reçue) sous un autre rang. `key` : l'emplacement demandé, que `launch` juge.
   */
  const refusalOf = (key: string | null, slot: SlotIdentity): string | null => {
    const lot = runtime.lotGuard.refusal(slot)
    if (lot) return lot
    const busy = Object.entries(store.getState().generations).some(
      ([other, generation]) =>
        other !== key &&
        generation.kind === 'continuation' &&
        generation.dialogueId === slot.dialogueId &&
        generation.target.parentNodeId === slot.parentNodeId &&
        generation.choiceKey === slot.choiceKey &&
        generation.target.outcome === slot.outcome &&
        (ACTIVE_STATUSES.has(generation.status) || generation.status === 'ready' || holdsText(generation)),
    )
    return busy ? SLOT_BUSY_MESSAGE : null
  }

  /**
   * Garde la demande jusqu'à ce que le lot de la scène soit lu : avant, rien ne dit s'il écrit déjà
   * cette suite. Faux si elle ne vaut plus : retirée par l'auteur, scène quittée, réponse changée.
   */
  const waitForLot = async (dialogueId: string, target: WriteSlotTarget): Promise<boolean> => {
    const key = writeSlotKey(dialogueId, target)
    const isHeld = () => store.getState().held[key] === true
    if (isHeld()) return false
    const targetKey = () => {
      const { choiceIndex, parentNodeId } = target
      if (choiceIndex === null) return null
      return choiceKeyOf(choicesOf(useGraphStore.getState().nodes, parentNodeId)?.[choiceIndex], choiceIndex)
    }
    const asked = targetKey()
    announceRefusal(LOT_READING_MESSAGE)
    dropKey(store, 'blocked', key)
    store.setState((state) => ({ held: { ...state.held, [key]: true } }))
    for (let reading = runtime.lotGuard.reading(dialogueId); reading && isHeld(); ) {
      await reading
      reading = runtime.lotGuard.reading(dialogueId)
    }
    if (!isHeld()) return false
    dropKey(store, 'held', key)
    const graph = useGraphStore.getState()
    if (openDialogueId(graph) !== dialogueId || isSceneReadOnly(graph)) return false
    if (targetKey() === asked) return true
    refuse(key, TARGET_CHANGED_MESSAGE)
    return false
  }

  /**
   * « 4 ISSUES » : un job par issue vide, consigne commune. Le premier part seul : un refus du
   * budget (429) arrête tout avant qu'un second ne parte ; les autres suivent en parallèle.
   */
  const launchGroup = async (graph: GraphState, target: WriteSlotTarget, expectedTokens: number | null): Promise<boolean> => {
    const dialogueId = openDialogueId(graph)
    if (!dialogueId || target.choiceIndex === null || store.getState().reachedBudget) return false
    const groupKey = writeSlotKey(dialogueId, target)
    if (runtime.startingGroups.has(groupKey)) return false
    const { parentNodeId, choiceIndex } = target
    const choiceKey = choiceKeyOf(choicesOf(graph.nodes, parentNodeId)?.[choiceIndex], choiceIndex)
    let refusal: string | null = null
    const outcomes = freeOutcomesOf(graph.nodes, parentNodeId, choiceIndex).filter((outcome) => {
      const reason = refusalOf(null, { dialogueId, parentNodeId, choiceKey, outcome })
      refusal ??= reason
      return reason === null
    })
    if (outcomes.length === 0) {
      if (refusal) refuse(groupKey, refusal)
      return false
    }
    // Une copie : les issues suivantes partent de cette scène, même si l'auteur en ouvre une autre.
    graph.ensureSceneStored()
    const scene = { ...useGraphStore.getState(), ensureSceneStored: () => {} }
    const from: LaunchScene = {
      origin: captureDialogueOrigin(scene),
      getGraph: () => scene,
      ...(outcomes.length > 1 ? { group: { kept: false, saving: null } } : {}),
    }
    const written = writtenAt(groupKey)
    const perJob = expectedTokens === null ? null : Math.round(expectedTokens / outcomes.length)
    const keyOf = (outcome: TestOutcomeHandle) => writeSlotKey(dialogueId, { ...target, outcome })
    const launchOutcome = (outcome: TestOutcomeHandle) =>
      jobs.launch(keyOf(outcome), continuation(dialogueId, { ...target, outcome }, choiceKey, written), perJob, from)
    runtime.startingGroups.set(groupKey, { dialogueId, parentNodeId, choiceKey, outcomes })
    dropKey(store, 'blocked', groupKey)
    try {
      const [first, ...rest] = outcomes
      const firstKey = keyOf(first)
      await launchOutcome(first)
      const { generations, blocked } = store.getState()
      const started = generations[firstKey]
      if (!started || started.status === 'error') {
        // Refusé (budget) ou non créé (réseau, 4xx) : les autres échoueraient de même. La raison se
        // dit dans l'emplacement du groupe.
        const reason = started ? started.error?.message ?? 'La génération a échoué.' : blocked[firstKey]
        dropKey(store, 'generations', firstKey)
        dropKey(store, 'blocked', firstKey)
        if (reason) blockSlot(store, groupKey, reason)
        return false
      }
      store.setState((state) => ({
        instructions: omitKey(state.instructions, groupKey),
        graphSlot: isGraphSlot(state.graphSlot, groupKey) ? null : state.graphSlot,
      }))
      await Promise.all(rest.map(launchOutcome))
      return true
    } finally {
      runtime.startingGroups.delete(groupKey)
    }
  }

  const generate = async (
    target: WriteSlotTarget,
    { expectedTokens = null }: { expectedTokens?: number | null } = {},
  ): Promise<boolean> => {
    const opened = openDialogueId(useGraphStore.getState())
    if (opened && runtime.lotGuard.reading(opened) && !(await waitForLot(opened, target))) return false
    const graph = useGraphStore.getState()
    if (isGroupTarget(graph.nodes, target)) return launchGroup(graph, target, expectedTokens)
    const dialogueId = openDialogueId(graph)
    if (!dialogueId) return false
    const { parentNodeId, choiceIndex, outcome } = target
    const key = writeSlotKey(dialogueId, target)
    const choiceKey = choiceIndex === null ? null : choiceKeyOf(choicesOf(graph.nodes, parentNodeId)?.[choiceIndex], choiceIndex)
    const refusal =
      refusalOf(key, { dialogueId, parentNodeId, choiceKey, outcome }) ??
      // Réponse partie ou déjà reliée : l'appel serait payé pour un texte sans place.
      (resolveTargetIndex(graph.nodes, parentNodeId, choiceKey, outcome) === undefined ? TARGET_CHANGED_MESSAGE : null)
    if (refusal) {
      refuse(key, refusal)
      return false
    }
    return jobs.launch(key, continuation(dialogueId, target, choiceKey, writtenAt(key)), expectedTokens)
  }

  const generateOpening = async (
    speaker: string,
    { expectedTokens = null }: { expectedTokens?: number | null } = {},
  ): Promise<boolean> => {
    const graph = useGraphStore.getState()
    const dialogueId = openDialogueId(graph)
    if (!dialogueId || graph.nodes.some((node) => node.id === OPENING_NODE_ID)) return false
    const key = openingSlotKey(dialogueId)
    return jobs.launch(
      key,
      {
        kind: 'opening',
        opening: true,
        choiceKey: null,
        nodeId: null,
        replaceIndex: null,
        dialogueId,
        target: { parentNodeId: '', choiceIndex: null, outcome: null, speaker },
        instructions: writtenAt(key) || OPENING_DEFAULT_INSTRUCTION,
      },
      expectedTokens,
    )
  }

  const retry = async (key: string): Promise<boolean> => {
    const { generations, instructions } = store.getState()
    const generation = generations[key]
    if (!generation || ACTIVE_STATUSES.has(generation.status)) return false
    const lost = lostStream(generation) ? persistedJobOf(generation) : null
    if (lost && openDialogueId(useGraphStore.getState()) === generation.dialogueId) {
      // Job que le serveur ne connaît plus : une nouvelle génération part.
      announceStart(runtime, key)
      jobs.reopen(key, lost, generation.draft, () => {
        runtime.relaunching.add(key)
        void retry(key).finally(() => runtime.relaunching.delete(key))
      })
      return true
    }
    const { expectedTokens } = generation
    if (generation.kind === 'variant') {
      // La consigne de la variante en échec, corrigée s'il y a lieu, jamais celle de l'option affichée.
      return startVariant(generation.nodeId as string, generation.replaceIndex, {
        expectedTokens,
        instructions: instructions[key] ?? generation.instructions,
      })
    }
    if (generation.kind === 'opening') return generateOpening(generation.target.speaker, { expectedTokens })
    return generate(generation.target, { expectedTokens })
  }

  const cancelHeld = (key: string): void => dropKey(store, 'held', key)

  return { generate, generateOpening, retry, cancelHeld } satisfies Partial<WriteSlotActions>
}
