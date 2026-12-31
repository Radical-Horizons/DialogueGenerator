import type { ABTestHistoryItem } from '../../types/template'
import { AB_TEST_STATUS_LABELS, scoreBarPercent, scoreHistorySeries } from '../../utils/abTestCharts'
import { ABTestBar } from './ABTestBar'
import { useAbTestChrome } from './abTestChrome'
import { TemplateOptions, type TemplateOption } from './TemplateOptions'

/** Essais passés, et l'évolution du score d'un template d'un essai à l'autre. */
export function ABTestHistory({
  history,
  options,
  evolutionId,
  onEvolution,
  onOpen,
}: {
  history: ABTestHistoryItem[]
  options: readonly TemplateOption[]
  evolutionId: string
  onEvolution: (templateId: string) => void
  onOpen: (testId: string) => void
}) {
  const { type, fieldStyle, buttonStyle } = useAbTestChrome()
  const evolution = evolutionId ? scoreHistorySeries(history, evolutionId) : []

  return (
    <>
      <h3 style={{ marginTop: 24, fontSize: `${type.titleFontRem}rem` }}>Historique</h3>
      {history.length === 0 ? (
        <p data-testid="ab-test-history-empty">Aucun essai A/B</p>
      ) : (
        <ul data-testid="ab-test-history" style={{ listStyle: 'none', padding: 0 }}>
          {history.map((item) => (
            <li key={item.testId} style={{ marginBottom: 8 }}>
              <button
                type="button"
                data-testid={`ab-test-history-item-${item.testId}`}
                onClick={() => onOpen(item.testId)}
                style={{ ...buttonStyle, width: '100%', textAlign: 'left' }}
              >
                {item.templateAName} vs {item.templateBName} — {AB_TEST_STATUS_LABELS[item.status]}
              </button>
            </li>
          ))}
        </ul>
      )}

      <label htmlFor="ab-test-evolution" style={{ display: 'block', marginTop: 12 }}>
        Évolution d’un template
      </label>
      <select
        id="ab-test-evolution"
        data-testid="ab-test-evolution"
        value={evolutionId}
        onChange={(event) => onEvolution(event.target.value)}
        style={fieldStyle}
      >
        <TemplateOptions options={options} />
      </select>
      {evolution.map((point) => (
        <ABTestBar
          key={point.testId}
          percent={scoreBarPercent(point.mean)}
          label={`${point.createdAt.slice(0, 10)} — ${point.mean.toFixed(1)}`}
        />
      ))}
    </>
  )
}
