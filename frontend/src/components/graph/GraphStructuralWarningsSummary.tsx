import { theme } from '../../theme'
import type { GraphValidationWarningSummary } from '../../utils/graphValidationSummary'
import { countLabel } from '../../utils/countLabel'
import { CyclesSummary } from './CyclesSummary'

interface GraphStructuralWarningsSummaryProps {
  warningSummary: GraphValidationWarningSummary
}

/**
 * Résumé textuel de la structure : sans lien entrant, jamais atteintes (FR40) + cycles visibles (FR41).
 */
export function GraphStructuralWarningsSummary({
  warningSummary,
}: GraphStructuralWarningsSummaryProps) {
  const orphanCount = warningSummary.countsByType.orphan_node ?? 0
  const unreachableCount = warningSummary.countsByType.unreachable_node ?? 0
  const cycleCount = warningSummary.cycleCount
  if (orphanCount === 0 && unreachableCount === 0 && cycleCount === 0) {
    return null
  }

  const parts: string[] = []
  if (orphanCount > 0) {
    parts.push(
      `${countLabel(orphanCount, 'réplique')} sans lien entrant`
    )
  }
  if (unreachableCount > 0) {
    parts.push(
      `${countLabel(unreachableCount, 'réplique jamais atteinte', 'répliques jamais atteintes')} depuis l’ouverture`
    )
  }

  return (
    <div style={{ marginBottom: '0.75rem' }}>
      {parts.length > 0 ? (
        <div
          data-testid="structural-topology-summary"
          style={{
            fontSize: '0.75rem',
            color: theme.state.warning.color,
            marginBottom: cycleCount > 0 ? '0.35rem' : 0,
            opacity: 0.95,
            lineHeight: 1.35,
          }}
        >
          {parts.join(' · ')}
        </div>
      ) : null}
      <CyclesSummary visibleCycleCount={cycleCount} />
    </div>
  )
}
