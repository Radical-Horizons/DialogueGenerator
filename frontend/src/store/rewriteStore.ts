/**
 * Réécrire une sélection (story 20.13, board `Reecrire`) : une seule réécriture active à la fois,
 * en mémoire de session. Le store garde la plage, la consigne, les trois propositions et l'état
 * du diff ; `rewrite/fieldText` écrit le texte, et toute une acceptation tient en une étape d'undo.
 */
import { create } from 'zustand'
import { estimateRewriteSpan, rewriteSpan } from '../api/graphRewrite'
import { changesOf, textWithChanges, type ActiveRewrite, type RewriteTarget } from '../utils/rewriteModel'
import { lineEditStartText } from './editJournal/lineFields'
import { recordLineRetouche } from './editJournal/lineVersions'
import { useGraphStore } from './graphStore'
import { createRewriteWriter, readFieldText } from './rewrite/fieldText'
import { buildRewriteRequest } from './rewrite/request'
import type { GraphState } from './types/graphState'
import { modelRequestError } from './utils/conversationErrors'
import { openDialogueId } from './utils/dialogueOrigin'

export interface OpenRewriteArgs extends Omit<RewriteTarget, 'choiceKey'> {
  ownerId: string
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

const writer = createRewriteWriter()
// Taille de la pile d'undo au refus : CTRL+Z juste après réaffiche la proposition.
let refusedUndoLength: number | null = null
// Jetons des dernières demandes : une réponse d'une réécriture fermée ou relancée est ignorée.
// Deux compteurs : une estimation relancée pendant l'appel ne doit pas faire jeter sa réponse.
let estimateSeq = 0
let launchSeq = 0

/** Réécriture de la réplique acceptée en entier : une version « Retouchée » au journal (20.17). */
function recordAcceptedRewrite(rewrite: ActiveRewrite): void {
  if (rewrite.field !== 'line') return
  // Champ ouvert : la version d'avant est le texte de l'ouverture, pas la saisie en cours.
  const before = lineEditStartText(rewrite.nodeId) ?? rewrite.baseText
  recordLineRetouche(rewrite.nodeId, before, { rewrite: true, dialogueId: rewrite.dialogueId })
}

export const useRewriteStore = create<RewriteStoreState>((set, get) => {
  const patch = (changes: Partial<ActiveRewrite>) => {
    const active = get().active
    if (active) set({ active: { ...active, ...changes } })
  }

  /** Retire l'acceptation partielle (CTRL+→) avant de changer de proposition ou de refuser. */
  const undoPartialAcceptance = (rewrite: ActiveRewrite): void => {
    if (rewrite.accepted > 0) writer.restore(rewrite, rewrite.baseText)
  }

  /** Écrit la proposition jusqu'au changement `accepted`. */
  const accept = (rewrite: ActiveRewrite, accepted: number): void => {
    const isComplete = accepted === rewrite.changes.length
    writer.accept(rewrite, textWithChanges(rewrite, accepted), rewrite.accepted === 0)
    if (isComplete) recordAcceptedRewrite(rewrite)
    patch({ accepted, status: isComplete ? 'accepted' : 'proposal' })
  }

  /** Défait l'étape de l'acceptation : le texte revient, la proposition se réaffiche. */
  const undoAccepted = (): boolean => {
    if (!writer.undo()) {
      get().close()
      return false
    }
    patch({ status: 'proposal', accepted: 0 })
    return true
  }

  return {
    active: null,

    open: ({ ownerId, nodeId, field, choiceKey = null, start, end }) => {
      const graph = useGraphStore.getState()
      const dialogueId = openDialogueId(graph)
      if (!dialogueId) return false
      const baseText = readFieldText(graph, { nodeId, field, choiceKey })
      if (start < 0 || end > baseText.length || start >= end) return false
      if (baseText.slice(start, end).trim() === '') return false
      if (get().active) get().close()
      ensureGraphSubscription()
      writer.forgetStep()
      refusedUndoLength = null
      set({
        active: {
          ownerId,
          dialogueId,
          nodeId,
          field,
          choiceKey,
          baseText,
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
        const estimate = await estimateRewriteSpan(await buildRewriteRequest(active))
        if (seq !== estimateSeq) return
        patch({
          estimate: { tokens: estimate.prompt_tokens + estimate.completion_tokens, costEur: estimate.estimated_cost_eur },
          estimateState: 'ready',
        })
      } catch {
        if (seq === estimateSeq) patch({ estimateState: 'error' })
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
        const { variants, cost_eur } = await rewriteSpan(await buildRewriteRequest(active))
        if (seq !== launchSeq) return
        patch({
          status: 'proposal',
          proposals: variants,
          index: 0,
          changes: changesOf(active, variants[0] ?? ''),
          accepted: 0,
          costEur: cost_eur,
          error: null,
        })
      } catch (error) {
        if (seq !== launchSeq) return
        patch({ status: previous, error: modelRequestError(error, 'la réécriture') })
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
      if (active?.status === 'proposal') accept(active, active.changes.length)
    },

    acceptNext: () => {
      const active = get().active
      if (active?.status === 'proposal') accept(active, Math.min(active.accepted + 1, active.changes.length))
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
        if (refusedUndoLength === useGraphStore.getState().undoStack.length) {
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
      if (active?.status === 'proposal' && active.accepted > 0) writer.undo()
      get().discard()
    },

    discard: () => {
      estimateSeq++
      launchSeq++
      writer.forgetStep()
      refusedUndoLength = null
      if (get().active) set({ active: null })
    },
  }
})

/**
 * Le texte a bougé sans la réécriture : défaire (↶) remet la proposition ; toute autre
 * retouche, un nœud ou une réponse partis, un autre dialogue, la ferment sans rien écrire.
 */
function syncWithGraph(state: GraphState): void {
  if (writer.isWriting()) return
  const { active, discard } = useRewriteStore.getState()
  if (!active) return
  const text = openDialogueId(state) === active.dialogueId ? readFieldText(state, active) : null
  if (text === textWithChanges(active, active.accepted)) return
  // ↶ de la barre ou de la palette : le texte est revenu à l'original.
  if (text === active.baseText) {
    writer.forgetStep()
    useRewriteStore.setState({ active: { ...active, status: 'proposal', accepted: 0 } })
    return
  }
  discard()
}

let subscribed = false

/** Abonnement au graphe posé à la première ouverture : importer le store n'a aucun effet. */
function ensureGraphSubscription(): void {
  if (subscribed) return
  subscribed = true
  useGraphStore.subscribe(syncWithGraph)
}
