import type { ValidationErrorDetail } from '../types/graph'

export interface GraphValidationWarningSummary {
  visibleWarnings: ValidationErrorDetail[]
  countsByType: Record<string, number>
  cycleCount: number
}

/**
 * Nœuds à surligner pour les cycles encore non marqués intentionnels (aligné sur le filtre du panneau).
 */
export function visibleCycleHighlightNodeIds(
  validationErrors: ValidationErrorDetail[],
  intentionalCycleIds: readonly string[]
): string[] {
  const intentional = new Set(intentionalCycleIds)
  const ids = new Set<string>()
  for (const w of validationErrors) {
    if (w.type !== 'cycle_detected' || !w.cycle_nodes || !Array.isArray(w.cycle_nodes)) {
      continue
    }
    if (w.cycle_id && intentional.has(w.cycle_id)) {
      continue
    }
    for (const id of w.cycle_nodes) {
      if (typeof id === 'string') {
        ids.add(id)
      }
    }
  }
  return Array.from(ids)
}

function filterVisibleWarnings(
  validationErrors: ValidationErrorDetail[],
  intentionalCycles: string[]
): ValidationErrorDetail[] {
  return validationErrors
    .filter((error) => error.severity === 'warning')
    .filter((warning) => {
      if (warning.type === 'cycle_detected' && warning.cycle_id) {
        return !intentionalCycles.includes(warning.cycle_id)
      }
      return true
    })
}

export function summarizeGraphValidationWarnings(
  validationErrors: ValidationErrorDetail[],
  intentionalCycles: string[]
): GraphValidationWarningSummary {
  const visibleWarnings = filterVisibleWarnings(validationErrors, intentionalCycles)
  const countsByType = visibleWarnings.reduce<Record<string, number>>((acc, warning) => {
    const type = warning.type || 'other'
    acc[type] = (acc[type] ?? 0) + 1
    return acc
  }, {})

  return {
    visibleWarnings,
    countsByType,
    cycleCount: countsByType.cycle_detected ?? 0,
  }
}
