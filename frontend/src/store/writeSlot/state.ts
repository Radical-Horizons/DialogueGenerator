/**
 * État des emplacements à écrire et ses transitions simples. Rien ici ne lit un autre store ; les
 * gestes vivent dans les modules voisins, réunis par `store/writeSlotStore.ts`.
 */
import type { StoreApi } from 'zustand'
import type { BudgetResponse } from '../../types/costs'
import {
  followShownInstructions,
  provenanceForOption,
  writeSlotKey,
  type GeneratedProvenance,
  type LotArrival,
  type LotArrivalOutcome,
  type RedoOptions,
  type ReplyOption,
  type ReplyOptions,
  type WriteSlotGeneration,
  type WriteSlotTarget,
} from './model'

export interface WriteSlotData {
  /** Consigne au repos, par emplacement. */
  instructions: Record<string, string>
  generations: Record<string, WriteSlotGeneration>
  /** Refus du serveur au POST (429 sous le plafond) : la raison, par emplacement. */
  blocked: Record<string, string>
  /** Générations demandées pendant la lecture du lot de la scène : elles partent à la fin de cette lecture. */
  held: Record<string, true>
  /** Plafond atteint : dit en place dans chaque emplacement. */
  reachedBudget: BudgetResponse | null
  /** Emplacement ouvert dans le Graphe par « À ÉCRIRE ». */
  graphSlot: { dialogueId: string; target: WriteSlotTarget } | null
  /** Provenance « généré » de l'option affichée, par `dialogue|nœud`. */
  generated: Record<string, GeneratedProvenance>
  /** Options d'une réplique générée, par `dialogue|nœud`. */
  replies: Record<string, ReplyOptions>
  /** Résultats posés et options gardées depuis le chargement : l'historique d'usage se relit à chacun. */
  arrivals: number
  /** Réplique que la dernière génération a écrite (`dialogue|nœud`) : elle prend le focus s'il est libre. */
  arrivedReply: { key: string; at: number } | null
}

export interface WriteSlotActions {
  setInstructions: (key: string, text: string) => void
  /** Ouvre le champ « Consigne » de la prochaine variante, prérempli par celle de l'option affichée. */
  openRedoInstructions: (nodeId: string) => void
  closeRedoInstructions: (nodeId: string) => void
  openGraphSlot: (target: WriteSlotTarget) => void
  closeGraphSlot: () => void
  refreshBudget: () => Promise<void>
  /** CTRL+↵ : vrai si un job est demandé. */
  generate: (target: WriteSlotTarget, options?: { expectedTokens?: number | null }) => Promise<boolean>
  /** Renonce à une génération retenue par la lecture du lot : rien n'était parti. */
  cancelHeld: (key: string) => void
  interrupt: (key: string) => Promise<void>
  /** Réplique créée depuis le brouillon (ou le résultat en attente), reliée comme « taper ». */
  keepWritten: (key: string) => Promise<string | null>
  discard: (key: string) => void
  retry: (key: string) => Promise<boolean>
  /** Scène vide, CTRL+↵ : première réplique écrite par le job d'ouverture, nourrie par la fiche. */
  generateOpening: (speaker: string, options?: { expectedTokens?: number | null }) => Promise<boolean>
  /** Affiche l'option `index` de la réplique (dialogue ouvert). */
  showOption: (nodeId: string, index: number) => void
  /** Ajoute une option (même emplacement) ; faux si refusé. */
  variant: (nodeId: string, options?: RedoOptions) => Promise<boolean>
  /** Remplace l'option affichée par une nouvelle génération. */
  retryOption: (nodeId: string, options?: RedoOptions) => Promise<boolean>
  /** Garde l'option affichée : réplique validée, autres options écartées, rang inscrit. */
  keepOption: (nodeId: string) => Promise<void>
  /** Retire l'option affichée ; la dernière retire la réplique. */
  rejectOption: (nodeId: string) => Promise<void>
  /**
   * Revue en série (20.12 lot C) : la réplique entière part, options comprises ; l'emplacement
   * redevient une suite à écrire.
   */
  rejectReply: (nodeId: string) => Promise<void>
  fold: (nodeId: string) => void
  unfold: (nodeId: string) => void
  /** Régénérer une réplique existante : son texte devient l'option 1, une variante s'ajoute. */
  regenerate: (nodeId: string, options?: RedoOptions) => Promise<boolean>
  /** Oublie options et provenance d'une réplique écrite à la main (ouverture tapée). */
  forgetReply: (nodeId: string) => void
  /** Rouvre le flux des jobs gardés pour ce dialogue (rechargement, retour dans la scène). */
  resumeJobs: (dialogueId: string) => void
  /** Textes en attente du dialogue ouvert, replacés ou mis sans place après un changement de la scène. */
  settleWaiting: () => void
  /**
   * Résultat d'un lot (story 20.12) posé comme une arrivée d'emplacement : À VALIDER, une étape
   * d'undo, option et provenance « généré ». Rien n'est posé (ni effacé) si le dialogue n'est pas
   * ouvert, si le nœud existe déjà ou si la cible n'attend plus de suite.
   */
  applyLotArrival: (arrival: LotArrival) => Promise<LotArrivalOutcome>
  reset: () => void
}

export type WriteSlotState = WriteSlotData & WriteSlotActions

export const emptySlots = (): WriteSlotData => ({
  instructions: {},
  generations: {},
  blocked: {},
  held: {},
  reachedBudget: null,
  graphSlot: null,
  generated: {},
  replies: {},
  arrivals: 0,
  arrivedReply: null,
})

/** Le store, tel que les modules de `writeSlot/` le reçoivent. */
export type SlotStore = Pick<StoreApi<WriteSlotState>, 'getState' | 'setState'>

/**
 * L'option `index` devient celle de la réplique : sa teinte la suit, ainsi que le champ « Consigne »
 * ouvert et non retouché. `reply` : la réplique d'avant, dont `options` est la nouvelle liste.
 */
export function withShownOption(
  state: Pick<WriteSlotData, 'generated' | 'replies' | 'instructions'>,
  gk: string,
  reply: ReplyOptions,
  options: ReplyOption[],
  index: number,
): Pick<WriteSlotData, 'generated' | 'replies' | 'instructions'> {
  const option = options[index]
  const provenance = provenanceForOption(option)
  // Seule l'option affichée suit encore le texte d'un autre appareil.
  const settled = options.map((other, rank) =>
    rank === index || !other.elsewhere ? other : { ...other, elsewhere: undefined },
  )
  return {
    generated: provenance ? { ...state.generated, [gk]: provenance } : omitKey(state.generated, gk),
    replies: { ...state.replies, [gk]: { ...reply, options: settled, shown: index } },
    instructions: followShownInstructions(state.instructions, reply, option),
  }
}

export function omitKey<T>(record: Record<string, T>, key: string): Record<string, T> {
  const next = { ...record }
  delete next[key]
  return next
}

/** Cet emplacement est-il celui qu'« À ÉCRIRE » a ouvert dans le Graphe ? */
export const isGraphSlot = (graphSlot: WriteSlotData['graphSlot'], key: string): boolean =>
  graphSlot !== null && writeSlotKey(graphSlot.dialogueId, graphSlot.target) === key

/** Rien n'est écrit pour une clé absente : personne n'est prévenu pour rien. */
export function dropKey(
  store: SlotStore,
  field: 'instructions' | 'generations' | 'blocked' | 'held' | 'generated' | 'replies',
  key: string,
): void {
  store.setState((state) => (key in state[field] ? { [field]: omitKey<unknown>(state[field], key) } : state))
}

/** La génération que ce job a posée, si elle n'a été ni retirée ni remplacée depuis. */
export function generationOf(store: SlotStore, key: string, runId: number): WriteSlotGeneration | null {
  const generation = store.getState().generations[key]
  return generation && generation.runId === runId ? generation : null
}

export function patchGeneration(
  store: SlotStore,
  key: string,
  runId: number,
  patch: Partial<WriteSlotGeneration>,
): void {
  const generation = generationOf(store, key, runId)
  if (generation) {
    store.setState(({ generations }) => ({ generations: { ...generations, [key]: { ...generation, ...patch } } }))
  }
}

export function patchReply(store: SlotStore, gk: string, patch: Partial<ReplyOptions>): void {
  store.setState((state) => {
    const reply = state.replies[gk]
    return reply ? { replies: { ...state.replies, [gk]: { ...reply, ...patch } } } : state
  })
}

/** La raison d'un refus, dite dans l'emplacement. */
export function blockSlot(store: SlotStore, key: string, reason: string): void {
  store.setState((state) => ({ blocked: { ...state.blocked, [key]: reason } }))
}
