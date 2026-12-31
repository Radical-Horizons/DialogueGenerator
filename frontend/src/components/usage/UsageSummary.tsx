/** Haut de l'écran Usage et coûts : budget du mois, chiffres de la période et leurs écarts. */
import type { LLMUsageStatistics } from '../../api/llmUsage'
import type { BudgetResponse } from '../../types/costs'
import { formatCost, formatDurationMs, formatNumber, formatPercent } from '../../utils/formatCurrency'
import { figureDeltas, nothingBeforeText } from './evolutionModel'
import { budgetStatusOf } from './usageModel'

/** Budget, quota et coûts d'usage sont calculés en dollars. */
const usd = (cost: number): string => formatCost(cost, 'USD')

export function UsageBudgetRow({ budget }: { budget: BudgetResponse }) {
  const status = budgetStatusOf(budget.percentage)
  const percent = formatPercent(budget.percentage, 0)
  return (
    <section id="budget" className="usage__section usage__budget" aria-label="Budget du mois">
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
  const deltas = figureDeltas(statistics)
  const nothingBefore = nothingBeforeText(statistics.previous)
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
    <section id="appels" className="usage__section" aria-label="Appels de la période">
      <dl className="usage__figures">
        {figures.map((figure, index) => (
          <div key={figure.label}>
            <dt className="usage__label">{figure.label}</dt>
            <dd className="usage__figure">{figure.value}</dd>
            <dd className="usage__figure-sub">{figure.sub}</dd>
            {deltas && <dd className="usage__figure-delta">{deltas[index]}</dd>}
          </div>
        ))}
      </dl>
      {nothingBefore && <p className="usage__nothing-before">{nothingBefore}</p>}
    </section>
  )
}
