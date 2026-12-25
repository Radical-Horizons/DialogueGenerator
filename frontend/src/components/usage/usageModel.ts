/** Données de l'écran Usage et coûts (board `Usage`) : libellés, période, tri. */
import type { UsageDurationGroup, UsageOutcome, UsageSort } from '../../api/llmUsage'

export const USAGE_PAGE_SIZE = 50

/** Jours de la période proposée à l'ouverture, aujourd'hui compris. */
const DEFAULT_PERIOD_DAYS = 30

export type UsageSortColumn = 'date' | 'duration'

export const OUTCOME_LABELS: Record<UsageOutcome, { mark: string; label: string }> = {
  success: { mark: '●', label: 'RÉUSSI' },
  failure: { mark: '▲', label: 'ÉCHEC' },
  interrupted: { mark: '■', label: 'INTERROMPU' },
}

const two = (n: number) => String(n).padStart(2, '0')

/** Jour à l'horloge du poste : « 2026-12-24 ». */
function localDay(date: Date): string {
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
}

export function defaultPeriod(now: Date = new Date()): { start: string; end: string } {
  const start = new Date(now)
  start.setDate(start.getDate() - (DEFAULT_PERIOD_DAYS - 1))
  return { start: localDay(start), end: localDay(now) }
}

/** Colonne déjà triée : le sens s'inverse. Sinon : le plus récent, ou le plus long, d'abord. */
export function nextSort(current: UsageSort, column: UsageSortColumn): UsageSort {
  return current === `${column}_desc` ? `${column}_asc` : `${column}_desc`
}

export function sortState(current: UsageSort, column: UsageSortColumn): 'ascending' | 'descending' | 'none' {
  if (current === `${column}_desc`) return 'descending'
  return current === `${column}_asc` ? 'ascending' : 'none'
}

/** Date d'un appel à l'heure du poste : « 22/12 16:42 ». */
export function formatCallDate(iso: string): string {
  const date = new Date(iso)
  return `${two(date.getDate())}/${two(date.getMonth() + 1)} ${two(date.getHours())}:${two(date.getMinutes())}`
}

/** Durée qui remplit la barre : une seule échelle pour les deux tableaux, sinon ils se liraient mal ensemble. */
export function durationScale(groups: readonly UsageDurationGroup[]): number {
  return Math.max(1, ...groups.map((g) => g.p95_duration_ms ?? g.median_duration_ms ?? 0))
}

export type BudgetTone = 'ok' | 'warning' | 'over'

export function budgetStatusOf(percentage: number): { tone: BudgetTone; label: string } {
  if (percentage >= 100) return { tone: 'over', label: 'BUDGET DÉPASSÉ' }
  if (percentage >= 90) return { tone: 'warning', label: 'APPROCHE DE LA LIMITE' }
  return { tone: 'ok', label: 'DANS LES LIMITES' }
}
