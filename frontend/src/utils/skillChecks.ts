export type SkillCheckIssue = 'succès_critique' | 'succès' | 'échec' | 'échec_critique'

/** Test d'une réponse (`Caractéristique+Compétence:DD`), découpé par `parseAttributeSkillTest`. */
export interface SkillCheckDefinition {
  attributeId: string
  skillId: string
  dc: number
}

export interface SkillCheckPreviewState {
  attributes: Record<string, number>
  skills: Record<string, number>
}

export interface SkillCheckResult {
  score: number
  issue: SkillCheckIssue
}

function skillCheckIssueFromMargin(margin: number): SkillCheckIssue {
  if (margin >= 5) return 'succès_critique'
  if (margin >= 0) return 'succès'
  if (margin <= -5) return 'échec_critique'
  return 'échec'
}

export function evaluateSkillCheck(check: SkillCheckDefinition, state: SkillCheckPreviewState): SkillCheckResult {
  const score = (state.attributes[check.attributeId] ?? 0) + (state.skills[check.skillId] ?? 0)
  return { score, issue: skillCheckIssueFromMargin(score - check.dc) }
}

export function formatSkillCheckSummary(check: SkillCheckDefinition, result: SkillCheckResult): string {
  return `${check.attributeId} + ${check.skillId} vs DD ${check.dc} : score ${result.score}, ${result.issue}`
}
