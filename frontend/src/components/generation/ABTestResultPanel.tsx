import { redesignText } from '../../theme/redesignTokens'
import { AB_TEST_STATUS_LABELS, costBarPercents, isAbTestActive, scoreBarPercent, winnerLabel } from '../../utils/abTestCharts'
import { ABTestBar } from './ABTestBar'
import { useAbTestChrome } from './abTestChrome'
import { ABTestGeneration } from './ABTestGeneration'
import type { AbTests } from './useAbTests'

/** Essai ouvert : gagnant, scores et coûts, comparaison au run parent, puis chaque génération. */
export function ABTestResultPanel({
  tests: { result, parentResult, busy, rerun, rate },
}: {
  tests: AbTests
}) {
  const { buttonStyle } = useAbTestChrome()
  if (!result) return <p>Lancer un essai ou en ouvrir un dans l’historique.</p>
  const costs = costBarPercents(result.totals.templateA, result.totals.templateB)

  return (
    <>
      <p data-testid="ab-test-status">
        Statut : {AB_TEST_STATUS_LABELS[result.status]}
        {result.status === 'running' || result.status === 'interrupted'
          ? ` (${result.current}/${result.total})`
          : ''}
      </p>
      {result.error ? <p data-testid="ab-test-result-error">{result.error}</p> : null}
      <p data-testid="ab-test-winner">
        Gagnant : {winnerLabel(result)}
      </p>
      <p style={{ fontSize: '0.85rem', color: redesignText.secondary }}>
        {result.scoreVarianceNote}
      </p>
      <ABTestBar
        percent={scoreBarPercent(result.totals.templateA?.meanOverall ?? null)}
        label={`${result.templateAName} : note ${result.totals.templateA?.meanOverall ?? '—'}`}
      />
      <ABTestBar
        percent={scoreBarPercent(result.totals.templateB?.meanOverall ?? null)}
        label={`${result.templateBName} : note ${result.totals.templateB?.meanOverall ?? '—'}`}
      />
      <ABTestBar
        percent={costs.a}
        label={`${result.templateAName} : coût ${result.totals.templateA?.totalCostEur ?? 0} €`}
      />
      <ABTestBar
        percent={costs.b}
        label={`${result.templateBName} : coût ${result.totals.templateB?.totalCostEur ?? 0} €`}
      />
      {parentResult ? (
        <div data-testid="ab-test-overlay" style={{ marginTop: 16 }}>
          <h3>Comparaison avec l’essai d’origine</h3>
          <p>
            Avant : {winnerLabel(parentResult)} (
            {parentResult.totals.templateA?.meanOverall ?? '—'} /{' '}
            {parentResult.totals.templateB?.meanOverall ?? '—'})
          </p>
          <p>
            Après : {winnerLabel(result)} (
            {result.totals.templateA?.meanOverall ?? '—'} /{' '}
            {result.totals.templateB?.meanOverall ?? '—'})
          </p>
        </div>
      ) : null}
      <button
        type="button"
        data-testid="ab-test-rerun-btn"
        disabled={busy || isAbTestActive(result.status)}
        onClick={() => void rerun()}
        style={{ ...buttonStyle, marginTop: 12 }}
      >
        Relancer
      </button>
      <ul style={{ listStyle: 'none', padding: 0, marginTop: 16 }}>
        {result.generations.map((generation) => (
          <ABTestGeneration
            key={generation.id}
            generation={generation}
            onRate={(thumb) => void rate(generation.id, thumb)}
          />
        ))}
      </ul>
    </>
  )
}
