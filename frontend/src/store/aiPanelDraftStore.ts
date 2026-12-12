/**
 * Brouillon du panneau de génération IA, par dialogue, le temps de la session (story 20.27
 * lot C). Quitter la scène panneau ouvert (« réglages du budget », palette, accueil) le démonte :
 * sans ce brouillon, les instructions tapées étaient perdues. Au retour dans la même scène, le
 * panneau se rouvre sur la même cible, texte et plafond compris. Une génération réussie
 * l'efface ; fermer le panneau garde le texte pour la prochaine ouverture sur la même cible.
 * Rien n'est écrit dans le document.
 */
import { create } from 'zustand'
import type { TestOutcomeHandle } from '../utils/graphEdgeBuilders'

export interface AIPanelDraft {
  nodeId: string
  choiceIndex: number | null
  outcome: TestOutcomeHandle | null
  instructions: string
  /** Plafond du panneau ; `undefined` = celui des Réglages, `null` = libre. */
  maxChoices?: number | null
  /** Panneau ouvert quand la scène a été quittée. */
  open: boolean
}

export type AIPanelTarget = Pick<AIPanelDraft, 'nodeId' | 'choiceIndex' | 'outcome'>

interface AIPanelDraftState {
  drafts: Record<string, AIPanelDraft>
  /** Écrit le texte du panneau ; le drapeau `open` du brouillon existant est gardé. */
  saveDraft: (dialogueId: string, draft: Omit<AIPanelDraft, 'open'>) => void
  /** Panneau ouvert sur cette cible : garde le brouillon de la même cible, sinon en ouvre un vide. */
  markDraftOpen: (dialogueId: string, target: AIPanelTarget) => void
  setDraftOpen: (dialogueId: string, open: boolean) => void
  clearDraft: (dialogueId: string) => void
}

export const useAIPanelDraftStore = create<AIPanelDraftState>((set) => ({
  drafts: {},
  saveDraft: (dialogueId, draft) =>
    set((state) => ({
      drafts: {
        ...state.drafts,
        [dialogueId]: { ...draft, open: state.drafts[dialogueId]?.open ?? true },
      },
    })),
  markDraftOpen: (dialogueId, target) =>
    set((state) => {
      const draft = state.drafts[dialogueId]
      const same =
        draft &&
        draft.nodeId === target.nodeId &&
        draft.choiceIndex === target.choiceIndex &&
        draft.outcome === target.outcome
      return {
        drafts: {
          ...state.drafts,
          [dialogueId]: same ? { ...draft, open: true } : { ...target, instructions: '', open: true },
        },
      }
    }),
  setDraftOpen: (dialogueId, open) =>
    set((state) => {
      const draft = state.drafts[dialogueId]
      if (!draft || draft.open === open) return state
      return { drafts: { ...state.drafts, [dialogueId]: { ...draft, open } } }
    }),
  clearDraft: (dialogueId) =>
    set((state) => {
      if (!(dialogueId in state.drafts)) return state
      const drafts = { ...state.drafts }
      delete drafts[dialogueId]
      return { drafts }
    }),
}))

/** Brouillon de ce dialogue s'il vise la même cible, sinon `null`. */
export function draftFor(dialogueId: string | null, target: AIPanelTarget): AIPanelDraft | null {
  if (!dialogueId) return null
  const draft = useAIPanelDraftStore.getState().drafts[dialogueId]
  if (!draft) return null
  return draft.nodeId === target.nodeId &&
    draft.choiceIndex === target.choiceIndex &&
    draft.outcome === target.outcome
    ? draft
    : null
}
