/**
 * Réécrire une sélection (story 20.13, board `Reecrire`) : une seule réécriture active à la fois,
 * en mémoire de session. Le store garde la plage, la consigne, les trois propositions et l'état
 * du diff ; il n'écrit le texte que par les écrivains existants (`commitNodeText`,
 * `commitChoiceText`) et toute une acceptation tient en une étape d'undo.
 *
 * Positions en UTF-16 du texte brut (`*…*` compris), comme `parseDialogueLine`.
 */
import { create } from 'zustand'
import { estimateRewriteSpan, rewriteSpan } from '../api/graphRewrite'
import type { RewriteSpanField, RewriteSpanRequest } from '../types/graph'
import { serializeDialogueNodesForApi } from '../utils/dialoguePathContext'
import { currentGraphGenerationSettings } from '../utils/graphGenerationSettings'
import { applyChanges, diffWords, shiftChanges, type WordChange } from '../utils/wordDiff'
import { lineEditStartText, recordLineRetouche } from './editJournalStore'
import { useGraphStore } from './graphStore'
import { useLLMStore } from './llmStore'
import { resolveSceneAuthorProfile } from './sceneProfileStore'
import { openSceneGeneration } from './slices/sceneSlice'
import { openDialogueId } from './utils/dialogueOrigin'
import { commitChoiceText, commitNodeText, hasChoice, readChoiceText, readNodeText } from '../components/scene/nodeTextField'

export type RewriteStatus = 'compose' | 'loading' | 'proposal' | 'accepted' | 'refused'

export interface RewriteEstimate {
  tokens: number
  costEur: number
}

export interface ActiveRewrite {
  /** Champ visé : `nodeId` (réplique) ou `nodeId\u0000choiceKey` (réponse). */
  targetKey: string
  /** Instance du champ qui a ouvert la réécriture : seule elle dessine la carte et le diff. */
  ownerId: string
  dialogueId: string
  nodeId: string
  field: RewriteSpanField
  choiceKey: string | null
  /** Texte du champ à l'ouverture : la proposition n'a de sens que sur lui. */
  baseText: string
  start: number
  end: number
  instruction: string
  status: RewriteStatus
  proposals: string[]
  index: number
  /** Changements de la proposition affichée, positions dans `baseText`. */
  changes: WordChange[]
  /** Changements déjà écrits dans le texte (CTRL+→). */
  accepted: number
  error: string | null
  costEur: number | null
  estimate: RewriteEstimate | null
  estimateState: 'idle' | 'loading' | 'ready' | 'error'
}

export interface OpenRewriteArgs {
  ownerId: string
  nodeId: string
  field: RewriteSpanField
  choiceKey?: string | null
  start: number
  end: number
}

interface RewriteStoreState {
  active: ActiveRewrite | null
  open: (args: OpenRewriteArgs) => boolean
  setInstruction: (instruction: string) => void
  refreshEstimate: () => Promise<void>
  launch: () => Promise<void>
  select: (delta: 1 | -1) => void
  acceptAll: () => void
  acceptNext: () => void
  refuse: () => void
  review: () => void
  /** CTRL+Z juste après une acceptation ou un refus ; vrai si la touche a servi ici. */
  undoAfterDone: () => boolean
  close: () => void
  /** Ferme sans jamais toucher au texte (le texte a déjà bougé ailleurs). */
  discard: () => void
}

export function rewriteTargetKey(nodeId: string, field: RewriteSpanField, choiceKey?: string | null): string {
  return field === 'choice' ? `${nodeId}\u0000${choiceKey ?? ''}` : nodeId
}

/** Plage du texte final occupée par la proposition acceptée. */
export function acceptedRange(rewrite: ActiveRewrite): { start: number; end: number } {
  const replacement = rewrite.proposals[rewrite.index] ?? ''
  return { start: rewrite.start, end: rewrite.start + replacement.length }
}

/** Le texte attendu dans le champ pour l'état courant de la réécriture. */
export function expectedText(rewrite: ActiveRewrite): string {
  if (rewrite.status === 'accepted') return applyChanges(rewrite.baseText, rewrite.changes, rewrite.changes.length)
  return applyChanges(rewrite.baseText, rewrite.changes, rewrite.accepted)
}

type GraphStoreState = ReturnType<typeof useGraphStore.getState>

function readFieldText(state: GraphStoreState, rewrite: Pick<ActiveRewrite, 'nodeId' | 'field' | 'choiceKey'>): string | null {
  if (!state.nodes.some((n) => n.id === rewrite.nodeId)) return null
  if (rewrite.field === 'line') return readNodeText(rewrite.nodeId, 'line')(state)
  if (!rewrite.choiceKey || !hasChoice(state, rewrite.nodeId, rewrite.choiceKey)) return null
  return readChoiceText(rewrite.nodeId, rewrite.choiceKey)(state)
}

// Écriture en cours par ce store : l'abonnement au graphe ne la prend pas pour une retouche.
let writing = false
// Instantané d'undo poussé par la première acceptation : les suivantes le prolongent.
let stepSnapshot: unknown = null
// Taille de la pile d'undo au refus : CTRL+Z juste après réaffiche la proposition.
let refusedUndoLength: number | null = null
// Jetons des dernières demandes : une réponse d'une réécriture fermée ou relancée est ignorée.
// Deux compteurs : une estimation relancée pendant l'appel ne doit pas faire jeter sa réponse.
let estimateSeq = 0
let launchSeq = 0

function writeFieldText(rewrite: ActiveRewrite, text: string): void {
  writing = true
  try {
    if (rewrite.field === 'line') commitNodeText(rewrite.nodeId, 'line', text)
    else if (rewrite.choiceKey) commitChoiceText(rewrite.nodeId, rewrite.choiceKey, text)
  } finally {
    writing = false
  }
}

/** Réécriture de la réplique acceptée en entier : une version « Retouchée » au journal (20.17). */
function recordAcceptedRewrite(rewrite: ActiveRewrite): void {
  if (rewrite.field !== 'line') return
  // Champ ouvert : la version d'avant est le texte de l'ouverture, pas la saisie en cours.
  const before = lineEditStartText(rewrite.nodeId) ?? rewrite.baseText
  recordLineRetouche(rewrite.nodeId, before, { rewrite: true, dialogueId: rewrite.dialogueId })
}

/** Écrit le texte d'une acceptation : la première ouvre l'étape d'undo, les suivantes la prolongent. */
function writeAcceptance(rewrite: ActiveRewrite, text: string): void {
  const graph = useGraphStore.getState()
  graph.endFieldEditBurst()
  const top = graph.undoStack[graph.undoStack.length - 1]
  if (rewrite.accepted > 0 && stepSnapshot !== null && top === stepSnapshot) {
    graph.runWithoutUndoStep(() => writeFieldText(rewrite, text))
  } else {
    graph.runAsSingleUndoStep(() => writeFieldText(rewrite, text))
    const after = useGraphStore.getState().undoStack
    stepSnapshot = after[after.length - 1] ?? null
  }
  useGraphStore.getState().endFieldEditBurst()
}

/** Retire l'acceptation partielle (CTRL+→) avant de changer de proposition ou de refuser. */
function undoPartialAcceptance(rewrite: ActiveRewrite): void {
  if (rewrite.accepted === 0) return
  const graph = useGraphStore.getState()
  const top = graph.undoStack[graph.undoStack.length - 1]
  writing = true
  try {
    if (stepSnapshot !== null && top === stepSnapshot) graph.undo()
    else writeFieldText(rewrite, rewrite.baseText)
  } finally {
    writing = false
  }
  stepSnapshot = null
}

function changesOf(rewrite: Pick<ActiveRewrite, 'baseText' | 'start' | 'end'>, proposal: string): WordChange[] {
  return shiftChanges(diffWords(rewrite.baseText.slice(rewrite.start, rewrite.end), proposal), rewrite.start)
}

function errorMessage(error: unknown): string {
  const response = (error as { response?: { status?: number } })?.response
  switch (response?.status) {
    case 429:
      return 'Budget atteint : la réécriture n’est pas partie.'
    case 502:
      return 'Le modèle n’a pas produit de réécriture utilisable.'
    case 422:
      return 'Sélection invalide : rien n’est parti.'
    case 403:
      return 'Vous ne pouvez pas écrire dans cette scène.'
    default:
      return response ? 'La réécriture a échoué.' : 'Réseau indisponible : la réécriture n’est pas partie.'
  }
}

async function buildRequest(rewrite: ActiveRewrite): Promise<RewriteSpanRequest> {
  const graph = useGraphStore.getState()
  graph.ensureSceneStored()
  const state = useGraphStore.getState()
  const generation = openSceneGeneration({ scene: state.scene, nodes: state.nodes }, rewrite.nodeId)
  const model = useLLMStore.getState().model || undefined
  const authorProfile = generation.authorProfileId
    ? await resolveSceneAuthorProfile(generation.authorProfileId)
    : undefined
  return {
    ...currentGraphGenerationSettings(generation.maxContextTokens, model),
    dialogue_id: rewrite.dialogueId,
    node_id: rewrite.nodeId,
    field: rewrite.field,
    ...(rewrite.field === 'choice' && rewrite.choiceKey ? { choice_id: rewrite.choiceKey } : {}),
    text: rewrite.baseText,
    start: rewrite.start,
    end: rewrite.end,
    instruction: rewrite.instruction,
    context_selections: generation.contextSelections as unknown as Record<string, unknown>,
    npc_speaker_id: generation.npcSpeakerId,
    player_character_id: generation.playerCharacterId,
    narrative_tags: generation.narrativeTags,
    author_profile: authorProfile,
    llm_model_identifier: model,
    dialogue_nodes: serializeDialogueNodesForApi(state.nodes) as unknown as Array<Record<string, unknown>>,
  }
}

export const useRewriteStore = create<RewriteStoreState>((set, get) => {
  const patch = (changes: Partial<ActiveRewrite>) => {
    const active = get().active
    if (active) set({ active: { ...active, ...changes } })
  }

  return {
    active: null,

    open: ({ ownerId, nodeId, field, choiceKey = null, start, end }) => {
      const graph = useGraphStore.getState()
      const dialogueId = openDialogueId(graph)
      if (!dialogueId) return false
      const target = { nodeId, field, choiceKey }
      const text = readFieldText(graph, target)
      if (text === null || start < 0 || end > text.length || start >= end) return false
      if (text.slice(start, end).trim() === '') return false
      if (get().active) get().close()
      ensureGraphSubscription()
      stepSnapshot = null
      refusedUndoLength = null
      set({
        active: {
          targetKey: rewriteTargetKey(nodeId, field, choiceKey),
          ownerId,
          dialogueId,
          nodeId,
          field,
          choiceKey,
          baseText: text,
          start,
          end,
          instruction: '',
          status: 'compose',
          proposals: [],
          index: 0,
          changes: [],
          accepted: 0,
          error: null,
          costEur: null,
          estimate: null,
          estimateState: 'idle',
        },
      })
      void get().refreshEstimate()
      return true
    },

    setInstruction: (instruction) => patch({ instruction }),

    refreshEstimate: async () => {
      const active = get().active
      if (!active) return
      const seq = ++estimateSeq
      patch({ estimateState: 'loading' })
      try {
        const estimate = await estimateRewriteSpan(await buildRequest(active))
        if (seq !== estimateSeq || get().active?.targetKey !== active.targetKey) return
        patch({
          estimate: { tokens: estimate.prompt_tokens + estimate.completion_tokens, costEur: estimate.estimated_cost_eur },
          estimateState: 'ready',
        })
      } catch {
        if (seq === estimateSeq && get().active?.targetKey === active.targetKey) patch({ estimateState: 'error' })
      }
    },

    launch: async () => {
      const active = get().active
      if (!active || active.status === 'loading' || active.status === 'accepted' || active.status === 'refused') return
      undoPartialAcceptance(active)
      const seq = ++launchSeq
      const previous = active.status
      patch({ status: 'loading', error: null, accepted: 0 })
      try {
        const response = await rewriteSpan(await buildRequest(active))
        const current = get().active
        if (seq !== launchSeq || !current || current.targetKey !== active.targetKey) return
        const proposals = response.variants
        set({
          active: {
            ...current,
            status: 'proposal',
            proposals,
            index: 0,
            changes: changesOf(current, proposals[0] ?? ''),
            accepted: 0,
            costEur: response.cost_eur,
            error: null,
          },
        })
      } catch (error) {
        const current = get().active
        if (seq !== launchSeq || !current || current.targetKey !== active.targetKey) return
        patch({
          status: current.proposals.length > 0 && previous === 'proposal' ? 'proposal' : 'compose',
          error: errorMessage(error),
        })
      }
    },

    select: (delta) => {
      const active = get().active
      if (!active || active.status !== 'proposal' || active.proposals.length < 2) return
      undoPartialAcceptance(active)
      const count = active.proposals.length
      const index = (active.index + delta + count) % count
      patch({ index, changes: changesOf(active, active.proposals[index]), accepted: 0 })
    },

    acceptAll: () => {
      const active = get().active
      if (!active || active.status !== 'proposal') return
      writeAcceptance(active, applyChanges(active.baseText, active.changes, active.changes.length))
      recordAcceptedRewrite(active)
      patch({ status: 'accepted', accepted: active.changes.length })
    },

    acceptNext: () => {
      const active = get().active
      if (!active || active.status !== 'proposal') return
      const accepted = Math.min(active.accepted + 1, active.changes.length)
      writeAcceptance(active, applyChanges(active.baseText, active.changes, accepted))
      if (accepted >= active.changes.length) recordAcceptedRewrite(active)
      patch({ accepted, status: accepted >= active.changes.length ? 'accepted' : 'proposal' })
    },

    refuse: () => {
      const active = get().active
      if (!active) return
      if (active.status === 'compose' || active.status === 'loading') {
        get().close()
        return
      }
      if (active.status !== 'proposal') return
      undoPartialAcceptance(active)
      refusedUndoLength = useGraphStore.getState().undoStack.length
      patch({ status: 'refused', accepted: 0 })
    },

    review: () => {
      const active = get().active
      if (!active) return
      if (active.status === 'refused') {
        refusedUndoLength = null
        patch({ status: 'proposal', accepted: 0 })
        return
      }
      if (active.status === 'accepted') {
        undoAccepted()
      }
    },

    undoAfterDone: () => {
      const active = get().active
      if (!active) return false
      if (active.status === 'refused') {
        const graph = useGraphStore.getState()
        if (refusedUndoLength === graph.undoStack.length && readFieldText(graph, active) === active.baseText) {
          refusedUndoLength = null
          patch({ status: 'proposal', accepted: 0 })
          return true
        }
        get().close()
        return false
      }
      if (active.status === 'accepted' || (active.status === 'proposal' && active.accepted > 0)) {
        return undoAccepted()
      }
      return false
    },

    close: () => {
      // Quitter une acceptation partielle (CTRL+→) par une autre voie qu'ÉCHAP la défait, mais
      // seulement si son étape est encore au sommet : jamais un texte écrit depuis par l'auteur.
      const active = get().active
      if (active?.status === 'proposal' && active.accepted > 0) {
        const graph = useGraphStore.getState()
        if (stepSnapshot !== null && graph.undoStack[graph.undoStack.length - 1] === stepSnapshot) {
          writing = true
          try {
            graph.undo()
          } finally {
            writing = false
          }
        }
      }
      discard()
    },

    discard: () => discard(),
  }

  /** Ferme sans toucher au texte. */
  function discard(): void {
    estimateSeq++
    launchSeq++
    stepSnapshot = null
      refusedUndoLength = null
    if (get().active) set({ active: null })
  }

  /** Défait l'étape de l'acceptation : le texte revient, la proposition se réaffiche. */
  function undoAccepted(): boolean {
    const graph = useGraphStore.getState()
    const top = graph.undoStack[graph.undoStack.length - 1]
    if (stepSnapshot === null || top !== stepSnapshot) {
      get().close()
      return false
    }
    writing = true
    try {
      graph.undo()
    } finally {
      writing = false
    }
    stepSnapshot = null
    patch({ status: 'proposal', accepted: 0 })
    return true
  }
})

/**
 * Le texte a bougé sans la réécriture : défaire (↶) remet la proposition ; toute autre
 * retouche, un nœud ou une réponse partis, un autre dialogue, la ferment sans rien écrire.
 */
function syncWithGraph(state: GraphStoreState): void {
  if (writing) return
  const store = useRewriteStore.getState()
  const active = store.active
  if (!active) return
  if (openDialogueId(state) !== active.dialogueId) {
    store.discard()
    return
  }
  const text = readFieldText(state, active)
  if (text === null) {
    store.discard()
    return
  }
  if (text === expectedText(active)) return
  if (active.status === 'accepted' || active.status === 'proposal') {
    // ↶ de la barre ou de la palette : le texte est revenu à l'original.
    if (text === active.baseText) {
      stepSnapshot = null
      useRewriteStore.setState({ active: { ...active, status: 'proposal', accepted: 0 } })
      return
    }
  }
  store.discard()
}

let subscribed = false

/** Abonnement au graphe posé à la première ouverture : importer le store n'a aucun effet. */
function ensureGraphSubscription(): void {
  if (subscribed) return
  subscribed = true
  useGraphStore.subscribe(syncWithGraph)
}
