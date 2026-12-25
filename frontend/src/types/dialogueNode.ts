/** Données d'une réplique et de ses réponses, telles que le document enregistré les porte. */
import type { ChoiceEffectAtom } from './choiceEffects'
import type { RegenerationEntry } from './graph'
import type { ConditionAtomForm, VisibilityCombinator } from './visibilityConditions'

type EditableVisibilityConditions = {
  combinator: VisibilityCombinator
  items: ConditionAtomForm[]
}

export type Choice = {
  /** Identité stable des poignées et des liens (ADR-008). */
  choiceId?: string
  text: string
  targetNode?: string
  condition?: string
  visibilityConditions?: EditableVisibilityConditions
  choiceEffects?: ChoiceEffectAtom[]
  traitRequirements?: { trait: string; minValue: number }[]
  test?: string
  testCriticalFailureNode?: string
  testFailureNode?: string
  testSuccessNode?: string
  testCriticalSuccessNode?: string
  allowInfluenceForcing?: boolean
  influenceThreshold?: number
  influenceDelta?: number
  respectDelta?: number
  /** Fin voulue par l'auteur : la réponse ne mène nulle part exprès (story 20.8 lot B). */
  intendedEnd?: boolean
}

export type DialogueNodeData = {
  id: string
  title?: string
  speaker?: string
  line?: string
  visibilityConditions?: EditableVisibilityConditions
  choices?: Choice[]
  nextNode?: string
  lastGenerationInstructions?: string
  regenerationHistory?: RegenerationEntry[]
  contextGddHash?: string
  contextGddContentFingerprint?: string
  gddContextSelectionsSnapshot?: Record<string, unknown>
}
