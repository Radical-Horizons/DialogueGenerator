import { redesignSpacing, redesignState, redesignText } from '../../theme/redesignTokens'
import type { ABTestResult } from '../../types/template'
import {
  AB_TEST_STATUS_LABELS,
  costBarPercents,
  formatScore,
  isAbTestActive,
  scoreBarPercent,
  winnerLabel,
} from '../../utils/abTestCharts'
import { formatCurrency } from '../../utils/formatCurrency'
import { settingsHairline } from '../settings/settingsStyles'
import { ABTestBar } from './ABTestBar'
import { ABTestGeneration } from './ABTestGeneration'
import { templateMono, templateNote, useTemplateWindowStyles } from './templateWindowStyles'
import type { AbTests } from './useAbTests'

const cost = (value: number | undefined) => formatCurrency(value ?? 0, 'EUR', { maximumFractionDigits: 4 })

function Comparison({ label, result }: { label: string; result: ABTestResult }) {
  const { templateA, templateB } = result.totals
  return (
    <p style={{ margin: 0 }}>
      {label} : {winnerLabel(result)}{' '}
      <span style={templateMono}>
        ({formatScore(templateA?.meanOverall)} / {formatScore(templateB?.meanOverall)})
      </span>
    </p>
  )
}

/** Essai ouvert : gagnant, scores et coûts, comparaison au run parent, puis chaque génération. */
export function ABTestResultPanel({
  tests: { result, parentResult, busy, rerun, rate },
}: {
  tests: AbTests
}) {
  const { buttonStyle, labelStyle } = useTemplateWindowStyles()
  if (!result) return <p style={templateNote}>Lancer un essai ou en ouvrir un dans l’historique.</p>
  const { templateA, templateB } = result.totals
  const costs = costBarPercents(templateA, templateB)

  return (
    <>
      <p data-testid="ab-test-winner" style={{ margin: 0, fontSize: '17px', fontWeight: 500, color: redesignText.strong }}>
        Gagnant : {winnerLabel(result)}
      </p>
      <p data-testid="ab-test-status" style={{ ...templateNote, marginTop: redesignSpacing.xs }}>
        Statut : {AB_TEST_STATUS_LABELS[result.status]}
        {result.status === 'running' || result.status === 'interrupted' ? (
          <span style={templateMono}> ({result.current}/{result.total})</span>
        ) : null}
      </p>
      {result.error ? (
        <p data-testid="ab-test-result-error" style={{ margin: `${redesignSpacing.xs}px 0 0`, color: redesignState.error }}>
          {result.error}
        </p>
      ) : null}
      <p style={{ ...templateNote, margin: `${redesignSpacing.xs}px 0 ${redesignSpacing.md}px` }}>
        {result.scoreVarianceNote}
      </p>
      <ABTestBar
        percent={scoreBarPercent(templateA?.meanOverall ?? null)}
        label={`${result.templateAName} : note`}
        value={formatScore(templateA?.meanOverall)}
      />
      <ABTestBar
        percent={scoreBarPercent(templateB?.meanOverall ?? null)}
        label={`${result.templateBName} : note`}
        value={formatScore(templateB?.meanOverall)}
      />
      <ABTestBar percent={costs.a} label={`${result.templateAName} : coût`} value={cost(templateA?.totalCostEur)} />
      <ABTestBar percent={costs.b} label={`${result.templateBName} : coût`} value={cost(templateB?.totalCostEur)} />
      {parentResult ? (
        <div
          data-testid="ab-test-overlay"
          style={{ margin: `${redesignSpacing.md}px 0`, padding: `${redesignSpacing.md}px 0`, borderTop: settingsHairline }}
        >
          <h3 style={{ ...labelStyle, margin: `0 0 ${redesignSpacing.xs}px`, fontWeight: 400 }}>
            Comparaison avec l’essai d’origine
          </h3>
          <Comparison label="Avant" result={parentResult} />
          <Comparison label="Après" result={result} />
        </div>
      ) : null}
      <button
        type="button"
        data-testid="ab-test-rerun-btn"
        disabled={busy || isAbTestActive(result.status)}
        onClick={() => void rerun()}
        style={{ ...buttonStyle, marginTop: redesignSpacing.xs }}
      >
        Relancer
      </button>
      <ul style={{ listStyle: 'none', margin: `${redesignSpacing.lg}px 0 0`, padding: 0 }}>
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
