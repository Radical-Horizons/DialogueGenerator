import { redesignSpacing, redesignText } from '../../theme/redesignTokens'
import type { ABTestHistoryItem } from '../../types/template'
import { AB_TEST_STATUS_LABELS, formatScore, scoreBarPercent, scoreHistorySeries } from '../../utils/abTestCharts'
import { settingsHairline } from '../settings/settingsStyles'
import { StyledSelect } from '../shared/StyledSelect'
import { ABTestBar } from './ABTestBar'
import { TemplateLabelledField } from './TemplateLabelledField'
import { TemplateOptions, type TemplateOption } from './TemplateOptions'
import { templateNote, useTemplateWindowStyles } from './templateWindowStyles'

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
  const { fieldStyle, labelStyle } = useTemplateWindowStyles()
  const evolution = evolutionId ? scoreHistorySeries(history, evolutionId) : []

  return (
    <>
      <h3 style={{ ...labelStyle, margin: `${redesignSpacing.lg}px 0 ${redesignSpacing.xs}px`, fontWeight: 400 }}>
        Historique
      </h3>
      {history.length === 0 ? (
        <p data-testid="ab-test-history-empty" style={{ ...templateNote, marginBottom: redesignSpacing.md }}>
          Aucun essai A/B
        </p>
      ) : (
        <ul data-testid="ab-test-history" style={{ listStyle: 'none', margin: `0 0 ${redesignSpacing.md}px`, padding: 0 }}>
          {history.map((item) => (
            <li key={item.testId}>
              <button
                type="button"
                data-testid={`ab-test-history-item-${item.testId}`}
                onClick={() => onOpen(item.testId)}
                className="dg-list-row"
                style={{
                  width: '100%',
                  minHeight: fieldStyle.minHeight,
                  padding: '7px 9px',
                  border: 'none',
                  borderTop: settingsHairline,
                  borderRadius: 0,
                  textAlign: 'left',
                  fontSize: '13px',
                  color: redesignText.row,
                }}
              >
                {item.templateAName} vs {item.templateBName} — {AB_TEST_STATUS_LABELS[item.status]}
              </button>
            </li>
          ))}
        </ul>
      )}

      <TemplateLabelledField htmlFor="ab-test-evolution" label="Évolution d’un template">
        <StyledSelect
          id="ab-test-evolution"
          data-testid="ab-test-evolution"
          value={evolutionId}
          onChange={(event) => onEvolution(event.target.value)}
          style={fieldStyle}
        >
          <TemplateOptions options={options} />
        </StyledSelect>
      </TemplateLabelledField>
      {evolution.map((point) => (
        <ABTestBar
          key={point.testId}
          percent={scoreBarPercent(point.mean)}
          label={new Date(point.createdAt).toLocaleDateString('fr-FR')}
          value={formatScore(point.mean)}
        />
      ))}
    </>
  )
}
