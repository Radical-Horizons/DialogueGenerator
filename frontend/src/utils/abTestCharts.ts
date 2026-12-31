/**
 * Agrégats d'affichage A/B (barres CSS) — pas de lib charts.
 */
import type { ABTestHistoryItem, ABTestResult, ABTestSideTotals, ABTestStatus } from '../types/template'

export const AB_TEST_STATUS_LABELS: Record<ABTestStatus, string> = {
  queued: 'en attente',
  running: 'en cours',
  completed: 'terminé',
  failed: 'en échec',
  interrupted: 'interrompu',
}

/** Des générations sont encore à venir : on suit l'essai, on ne le relance pas. */
export function isAbTestActive(status: ABTestStatus): boolean {
  return status === 'queued' || status === 'running'
}

export function winnerLabel(result: ABTestResult): string {
  if (result.status !== 'completed') {
    return '—'
  }
  if (result.winnerTemplateId === result.templateAId) {
    return result.templateAName
  }
  if (result.winnerTemplateId === result.templateBId) {
    return result.templateBName
  }
  const meanA = result.totals.templateA?.meanOverall ?? null
  const meanB = result.totals.templateB?.meanOverall ?? null
  if (meanA == null || meanB == null) {
    return 'Pas de vainqueur'
  }
  return 'Égalité'
}

/** Note sur 10, à une décimale : « 7,5 ». */
export function formatScore(score: number | null | undefined): string {
  if (score == null) return '—'
  return score.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}

/** Largeur de barre d'une note sur 10. */
export function scoreBarPercent(mean: number | null): number {
  return mean == null ? 0 : Math.max(0, Math.min(100, mean * 10))
}

export function costBarPercents(
  sideA: ABTestSideTotals | undefined,
  sideB: ABTestSideTotals | undefined,
): { a: number; b: number } {
  const costA = sideA?.totalCostEur ?? 0
  const costB = sideB?.totalCostEur ?? 0
  const max = Math.max(costA, costB, 0.0001)
  return {
    a: Math.round((costA / max) * 100),
    b: Math.round((costB / max) * 100),
  }
}

export function scoreHistorySeries(
  history: ABTestHistoryItem[],
  templateId: string,
): Array<{ testId: string; createdAt: string; mean: number }> {
  return history
    .filter((item) => item.templateAId === templateId || item.templateBId === templateId)
    .map((item) => ({
      testId: item.testId,
      createdAt: item.createdAt,
      mean: item.templateAId === templateId ? item.meanScoreA : item.meanScoreB,
    }))
    .filter((point): point is { testId: string; createdAt: string; mean: number } => point.mean != null)
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
}

export function prebuiltAbTestId(slug: string): string {
  return `prebuilt:${slug}`
}
