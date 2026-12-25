/** Haut de l'écran Usage et coûts : budget du mois, chiffres de la période, coût par jour. */
import type { LLMUsageStatistics } from '../../api/llmUsage'
import type { BudgetResponse, UsageResponse } from '../../types/costs'
import { formatCost, formatDurationMs, formatNumber, formatPercent } from '../../utils/formatCurrency'
import { budgetStatusOf, monthDays } from './usageModel'

/** Budget, quota et coûts d'usage sont calculés en dollars. */
const usd = (cost: number): string => formatCost(cost, 'USD')

export function UsageBudgetRow({ budget }: { budget: BudgetResponse }) {
  const status = budgetStatusOf(budget.percentage)
  const percent = formatPercent(budget.percentage, 0)
  return (
    <section className="usage__section usage__budget" aria-label="Budget du mois">
      <h2 className="usage__label">BUDGET DU MOIS · VOTRE COMPTE</h2>
      <span>
        <span className="usage__num usage__strong">{usd(budget.amount)}</span> dépensés sur{' '}
        <span className="usage__num">{usd(budget.quota)}</span>
      </span>
      <span className="usage__gauge" role="img" aria-label={`${percent} du budget utilisé`}>
        <span style={{ width: `${Math.min(100, Math.max(0, budget.percentage))}%` }} />
      </span>
      <span className="usage__num">{percent}</span>
      <span className="usage__secondary">
        <span className="usage__num usage__body">{usd(budget.remaining)}</span> restants
      </span>
      <span className={`usage__label usage__status usage__status--${status.tone}`}>{status.label}</span>
    </section>
  )
}

export function UsageFigures({ statistics }: { statistics: LLMUsageStatistics }) {
  const { calls_count: calls, success_count: successes, error_count: failures } = statistics
  const figures = [
    {
      label: 'DURÉE MÉDIANE',
      value: formatDurationMs(statistics.median_duration_ms),
      sub: statistics.median_duration_ms === null ? 'aucun appel réussi' : 'appels réussis',
    },
    {
      label: '95 % DES APPELS SOUS',
      value: formatDurationMs(statistics.p95_duration_ms),
      sub: statistics.p95_duration_ms === null ? 'moins de 20 réussis' : 'appels réussis',
    },
    {
      label: 'APPELS',
      value: formatNumber(calls),
      sub: `${formatNumber(successes)} ${successes > 1 ? 'réussis' : 'réussi'}`,
    },
    {
      label: 'ÉCHECS',
      value: formatNumber(failures),
      sub: `${formatPercent((failures / calls) * 100)} des appels`,
    },
    { label: 'INTERROMPUS', value: formatNumber(statistics.interrupted_count), sub: "par l'auteur" },
    {
      label: 'COÛT',
      value: usd(statistics.total_cost),
      sub: `${formatNumber(statistics.total_tokens)} tokens`,
    },
  ]
  return (
    <section className="usage__section" aria-label="Appels de la période">
      <dl className="usage__figures">
        {figures.map((figure) => (
          <div key={figure.label}>
            <dt className="usage__label">{figure.label}</dt>
            <dd className="usage__figure">{figure.value}</dd>
            <dd className="usage__figure-sub">{figure.sub}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

export function UsageMonthChart({ usage }: { usage: UsageResponse }) {
  const now = new Date()
  const days = monthDays(usage.daily_costs, now)
  const highest = Math.max(...days.map((d) => d.cost))
  const month = now.toLocaleDateString('fr-FR', { month: 'long' })
  return (
    <section className="usage__section">
      <h2 className="usage__label usage__title">COÛT PAR JOUR · MOIS EN COURS · VOTRE COMPTE</h2>
      <div className="usage__month" role="img" aria-label={`Coût par jour, ${usd(usage.total)} depuis le 1er ${month}`}>
        {days.map(({ day, cost }) => (
          <span key={day} className="usage__month-day" title={`${day} ${month} : ${usd(cost)}`}>
            <span
              className="usage__month-bar"
              style={{ height: highest > 0 ? `${(cost / highest) * 100}%` : 0, minHeight: cost > 0 ? 2 : 0 }}
            />
            <span className="usage__month-number">{day}</span>
          </span>
        ))}
      </div>
    </section>
  )
}
