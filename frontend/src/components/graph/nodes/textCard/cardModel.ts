import { TEST_RESULT_EDGE_CONFIG, type TestOutcomeHandle } from '../../../../utils/graphEdgeBuilders'
import { choiceHasNonemptyTest } from '../../../../utils/graphChoiceLabels'
import { isOutcomeWritten } from '../../../../utils/textCardGraph'
import type { TextCardChoice } from '../../../../utils/textCardLayout'
import type { RegenerationEntry } from '../../../../types/graph'
import type { VisibilityConditionsBlock } from '../../../../types/visibilityConditions'

export interface TextCardData {
  id: string
  speaker?: string
  title?: string
  line?: string
  choices?: TextCardChoice[]
  nextNode?: string
  status?: 'pending' | 'accepted'
  visibilityConditions?: VisibilityConditionsBlock
  lastGenerationInstructions?: string
  regenerationHistory?: RegenerationEntry[]
  validationErrors?: Array<{ message: string }>
  validationWarnings?: Array<{ message: string }>
  /** Posés par le canvas : issues qui mènent ici depuis la colonne d'avant, suites vers rien. */
  incomingOutcomes?: TestOutcomeHandle[]
  absentTargets?: string[]
  tag?: string
  consequences?: { flag?: string; description?: string }
  contextGddContentFingerprint?: unknown
  gddContextSelectionsSnapshot?: unknown
  [key: string]: unknown
}

export const writtenOutcomesOf = (choice: TextCardChoice, absentTargets: readonly string[] | undefined) =>
  TEST_RESULT_EDGE_CONFIG.filter(({ field }) => isOutcomeWritten(choice[field], absentTargets))

/** Une suite au moins est-elle écrite sous cette réponse ? */
export const hasWrittenFollowUp = (choice: TextCardChoice, absentTargets: readonly string[] | undefined) =>
  choiceHasNonemptyTest(choice)
    ? writtenOutcomesOf(choice, absentTargets).length > 0
    : isOutcomeWritten(choice.targetNode, absentTargets)
