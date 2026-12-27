/**
 * Réécriture d'une sélection (story 20.13) : ce qu'elle garde, et les textes et plages qui s'en
 * déduisent. Positions en UTF-16 du texte brut (`*…*` compris), comme `parseDialogueLine`.
 */
import type { RewriteSpanField } from '../types/graph'
import { applyChanges, diffWords, shiftChanges, type WordChange } from './wordDiff'

export type RewriteStatus = 'compose' | 'loading' | 'proposal' | 'accepted' | 'refused'

export interface RewriteEstimate {
  tokens: number
  costEur: number
}

/** Champ réécrit : une réplique, ou la réponse `choiceKey`. */
export interface RewriteTarget {
  nodeId: string
  field: RewriteSpanField
  choiceKey: string | null
}

export interface ActiveRewrite extends RewriteTarget {
  /** Instance du champ qui a ouvert la réécriture : seule elle dessine la carte et le diff. */
  ownerId: string
  dialogueId: string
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

/** Plage du texte final occupée par la proposition acceptée. */
export function acceptedRange({ proposals, index, start }: Pick<ActiveRewrite, 'proposals' | 'index' | 'start'>) {
  return { start, end: start + (proposals[index] ?? '').length }
}

/** Le texte attendu dans le champ quand `accepted` changements y sont écrits. */
export function textWithChanges({ baseText, changes }: Pick<ActiveRewrite, 'baseText' | 'changes'>, accepted: number): string {
  return applyChanges(baseText, changes, accepted)
}

/** Changements d'une proposition sur la plage choisie, en positions du texte du champ. */
export function changesOf({ baseText, start, end }: Pick<ActiveRewrite, 'baseText' | 'start' | 'end'>, proposal: string): WordChange[] {
  return shiftChanges(diffWords(baseText.slice(start, end), proposal), start)
}
