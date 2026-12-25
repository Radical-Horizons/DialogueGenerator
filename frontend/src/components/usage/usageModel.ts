/** Données de l'écran Usage et coûts (board `Usage`, état `durees`) : libellés, tri, mois. */
import type { UsageDurationGroup, UsageOutcome, UsageSort } from '../../api/llmUsage'
import type { DailyCost } from '../../types/costs'

export const USAGE_PAGE_SIZE = 50

/** Jours de la période proposée à l'ouverture, aujourd'hui compris. */
const DEFAULT_PERIOD_DAYS = 30

export type UsageSortColumn = 'date' | 'duration'

export const OUTCOME_LABELS: Record<UsageOutcome, { mark: string; label: string }> = {
  success: { mark: '●', label: 'RÉUSSI' },
  failure: { mark: '▲', label: 'ÉCHEC' },
  interrupted: { mark: '■', label: 'INTERROMPU' },
}

/** Les fichiers d'usage sont datés en UTC : la période aussi. */
export function defaultPeriod(now: Date = new Date()): { start: string; end: string } {
  const start = new Date(now)
  start.setUTCDate(start.getUTCDate() - (DEFAULT_PERIOD_DAYS - 1))
  return { start: start.toISOString().slice(0, 10), end: now.toISOString().slice(0, 10) }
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
  const two = (n: number) => String(n).padStart(2, '0')
  return `${two(date.getDate())}/${two(date.getMonth() + 1)} ${two(date.getHours())}:${two(date.getMinutes())}`
}

export interface MonthDay {
  day: number
  cost: number
}

/** Un jour par barre, du 1er à aujourd'hui : le serveur ne renvoie que les jours qui ont un coût. */
export function monthDays(dailyCosts: readonly DailyCost[], now: Date = new Date()): MonthDay[] {
  const costs = new Map(dailyCosts.map((d) => [Number(d.date.slice(8, 10)), d.cost]))
  const last = Math.max(now.getDate(), ...costs.keys())
  return Array.from({ length: last }, (_, i) => ({ day: i + 1, cost: costs.get(i + 1) ?? 0 }))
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
