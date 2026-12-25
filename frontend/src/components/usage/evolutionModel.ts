/** Évolution de l'usage (board `Usage`, états `evolution…`) : jours, échelles, lectures et écarts. */
import type { LLMUsageStatistics, UsageDay, UsagePreviousPeriod } from '../../api/llmUsage'
import { formatCost, formatDurationMs, formatNumber, formatPercent } from '../../utils/formatCurrency'

/** Hauteur d'un graphique, en px du board. */
export const PLOT_HEIGHT = 140
/** Hauteur de la plus haute barre : le reste loge les séparations et les hauteurs minimales. */
const BAR_HEIGHT = 126
const MIN_BAR_HEIGHT = 2

const DAY_MS = 86_400_000
/** Au-delà, seuls les jours entre le premier et le dernier appel sont montrés. */
const FULL_PERIOD_DAYS = 366
/** Au-delà, un même jour et mois peut revenir : l'année s'écrit. */
const UNAMBIGUOUS_DAYS = 365
const MODEL_COLORS = 3

// ── Jours ────────────────────────────────────────────────────────────────

/** Minuit universel d'un jour du calendrier : un simple rang, sans changement d'heure. */
const dayTime = (day: string) => new Date(`${day}T00:00:00Z`).getTime()

const emptyDay = (date: string): UsageDay => ({
  date,
  calls_count: 0,
  success_count: 0,
  error_count: 0,
  interrupted_count: 0,
  median_duration_ms: null,
  total_cost: 0,
  cost_by_model: [],
})

/** Tous les jours de la période, ceux sans appel compris : le serveur ne sert que les autres. */
export function chartDays({ days, start_date: start, end_date: end }: LLMUsageStatistics): UsageDay[] {
  if (days.length === 0) return []
  let first = dayTime(start ?? days[0].date)
  let last = dayTime(end ?? days[days.length - 1].date)
  if (last - first >= FULL_PERIOD_DAYS * DAY_MS) {
    first = dayTime(days[0].date)
    last = dayTime(days[days.length - 1].date)
  }
  const served = new Map(days.map((day) => [day.date, day]))
  return Array.from({ length: Math.round((last - first) / DAY_MS) + 1 }, (_, index) => {
    const date = new Date(first + index * DAY_MS).toISOString().slice(0, 10)
    return served.get(date) ?? emptyDay(date)
  })
}

const dateLabel = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Date(dayTime(day)).toLocaleDateString('fr-FR', { ...options, timeZone: 'UTC' })

export type DayLabel = (day: string, month: 'long' | 'short') => string

/** « ven. 11 décembre » ; l'année s'ajoute quand la période en couvre plus d'une. */
export function dayLabeler(days: readonly UsageDay[]): DayLabel {
  const year = days.length > UNAMBIGUOUS_DAYS ? 'numeric' : undefined
  return (day, month) => dateLabel(day, { weekday: 'short', day: 'numeric', month, year })
}

/** Premier, milieu et dernier jour : « 25 NOV. », « 9 DÉC. », « 24 DÉC. ». */
export function axisLabels(days: readonly UsageDay[]): string[] {
  const year = days.length > UNAMBIGUOUS_DAYS ? 'numeric' : undefined
  const last = days.length - 1
  return [...new Set([0, Math.floor(last / 2), last])].map((index) =>
    dateLabel(days[index].date, { day: 'numeric', month: 'short', year }).toUpperCase(),
  )
}

// ── Échelles ─────────────────────────────────────────────────────────────

/** Haut de l'échelle des durées, rond et de moitié ronde : 17 900 ms → 20 000 ms. */
export function durationCeiling(days: readonly UsageDay[]): number {
  const highest = Math.max(10, ...days.map((day) => day.median_duration_ms ?? 0))
  const unit = 10 ** Math.floor(Math.log10(highest))
  return unit * ([1, 2, 4, 6, 8].find((step) => step * unit >= highest) ?? 10)
}

/** Tracé de la médiane, rompu aux jours sans valeur. Abscisse en jours, ordonnée en px. */
export function durationPath(days: readonly UsageDay[], ceiling: number): string {
  let drawing = false
  return days
    .flatMap((day, index) => {
      if (day.median_duration_ms === null) {
        drawing = false
        return []
      }
      const command = drawing ? 'L' : 'M'
      drawing = true
      return [`${command}${index + 0.5} ${durationY(day.median_duration_ms, ceiling).toFixed(1)}`]
    })
    .join(' ')
}

export const durationY = (ms: number, ceiling: number): number => PLOT_HEIGHT * (1 - ms / ceiling)

/** Hauteur d'une part de barre ; une valeur infime reste visible. */
export const barHeight = (value: number, highest: number): number =>
  value > 0 && highest > 0 ? Math.max(MIN_BAR_HEIGHT, (value / highest) * BAR_HEIGHT) : 0

// ── Modèles ──────────────────────────────────────────────────────────────

export interface CostSeries {
  /** Modèle, ou « Autres modèles (n) ». */
  name: string
  /** Nom dans la lecture d'un jour. */
  shortName: string
  models: ReadonlySet<string>
}

/** Les trois modèles les plus chers de la période, puis tous les autres ensemble. */
export function costSeries(days: readonly UsageDay[]): CostSeries[] {
  const totals = new Map<string, number>()
  for (const { model, cost } of days.flatMap((day) => day.cost_by_model)) {
    totals.set(model, (totals.get(model) ?? 0) + cost)
  }
  const models = [...totals].sort(([a, x], [b, y]) => y - x || a.localeCompare(b)).map(([model]) => model)
  const others = models.slice(MODEL_COLORS)
  const series = models
    .slice(0, MODEL_COLORS)
    .map((model) => ({ name: model, shortName: model, models: new Set([model]) }))
  return others.length === 0
    ? series
    : [...series, { name: `Autres modèles (${others.length})`, shortName: 'autres modèles', models: new Set(others) }]
}

export const seriesCost = (day: UsageDay, { models }: CostSeries): number =>
  day.cost_by_model.reduce((sum, { model, cost }) => (models.has(model) ? sum + cost : sum), 0)

// ── Lecture d'un jour ────────────────────────────────────────────────────

/** Ce qu'un graphique dit d'un jour, à l'écran et au lecteur d'écran. */
export interface DayReading {
  /** `null` : la valeur manque, `detail` dit pourquoi. */
  value: string | null
  detail: string | null
  parts?: { name: string; value: string }[]
}

const NO_CALL: DayReading = { value: null, detail: 'aucun appel' }

export const usd = (cost: number): string => formatCost(cost, 'USD')

const plural = (count: number, one: string, many: string) => `${formatNumber(count)} ${count > 1 ? many : one}`

export const failureShare = (day: UsageDay): string =>
  day.calls_count === 0 ? '—' : formatPercent((day.error_count / day.calls_count) * 100)

export function durationReading(day: UsageDay): DayReading {
  if (day.calls_count === 0) return NO_CALL
  if (day.median_duration_ms === null) return { value: null, detail: 'aucun appel réussi' }
  return { value: formatDurationMs(day.median_duration_ms), detail: plural(day.success_count, 'réussi', 'réussis') }
}

export function callsReading(day: UsageDay): DayReading {
  if (day.calls_count === 0) return NO_CALL
  return {
    value: plural(day.calls_count, 'appel', 'appels'),
    detail:
      day.error_count === 0 ? 'aucun échec' : `${plural(day.error_count, 'échec', 'échecs')} (${failureShare(day)})`,
  }
}

/** Le détail par modèle ne répète pas le total quand il n'y a qu'une série. */
export function costReading(day: UsageDay, series: readonly CostSeries[]): DayReading {
  if (day.calls_count === 0) return NO_CALL
  const called = series.filter(({ models }) => day.cost_by_model.some(({ model }) => models.has(model)))
  return {
    value: usd(day.total_cost),
    detail: null,
    parts:
      series.length > 1 ? called.map((one) => ({ name: one.shortName, value: usd(seriesCost(day, one)) })) : undefined,
  }
}

export const readingText = (label: string, { value, detail, parts = [] }: DayReading): string =>
  [label, value, detail, ...parts.map((part) => `${part.value} ${part.name}`)].filter(Boolean).join(', ')

// ── Écarts avec la période d'avant ───────────────────────────────────────

const BEFORE = ' sur la période d’avant'
const MINUS = '−'

/** Écart signé ; un écart que l'affichage arrondit à zéro se dit « inchangé ». */
function signed(change: number, format: (value: number) => string): string {
  const size = format(Math.abs(change))
  if (size === format(0)) return 'inchangé'
  return `${change < 0 ? MINUS : '+'}${size}`
}

function durationDelta(now: number | null, before: number | null, missing: string): string {
  if (before === null) return `avant : ${missing}`
  return now === null ? `avant : ${formatDurationMs(before)}` : signed(now - before, formatDurationMs)
}

/** Écarts des six chiffres, dans leur ordre ; `null` s'il n'y a rien à comparer. */
export function figureDeltas(statistics: LLMUsageStatistics): string[] | null {
  const { previous } = statistics
  if (!previous || previous.calls_count === 0) return null
  const median = durationDelta(statistics.median_duration_ms, previous.median_duration_ms, 'aucun appel réussi')
  return [
    // Le premier écart dit à quoi tous se comparent.
    median.startsWith('avant') ? median : `${median}${BEFORE}`,
    durationDelta(statistics.p95_duration_ms, previous.p95_duration_ms, 'moins de 20 réussis'),
    signed(statistics.calls_count - previous.calls_count, formatNumber),
    signed(statistics.error_count - previous.error_count, formatNumber),
    signed(statistics.interrupted_count - previous.interrupted_count, formatNumber),
    // Au millionième : la somme de flottants laisse des restes que `formatCost` écrirait.
    signed(Math.round((statistics.total_cost - previous.total_cost) * 1e6) / 1e6, usd),
  ]
}

/** Phrase qui remplace les écarts quand la période d'avant n'a aucun appel. */
export function nothingBeforeText(previous: UsagePreviousPeriod | null): string | null {
  if (!previous || previous.calls_count > 0) return null
  const { start_date: start, end_date: end } = previous
  const year = start.slice(0, 4) === end.slice(0, 4) ? undefined : 'numeric'
  const label = (day: string) => dateLabel(day, { day: 'numeric', month: 'long', year })
  const period = start === end ? label(start) : `${label(start)} → ${label(end)}`
  return `Aucun appel sur la période d’avant (${period}) : pas d’écart à montrer.`
}
