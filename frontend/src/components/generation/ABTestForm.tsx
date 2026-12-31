import { redesignSpacing, redesignState } from '../../theme/redesignTokens'
import type { ABTestWinnerMode } from '../../types/template'
import { InactiveAction } from '../shared/InactiveAction'
import { StyledSelect } from '../shared/StyledSelect'
import { TemplateLabelledField } from './TemplateLabelledField'
import { TemplateOptions, type TemplateOption } from './TemplateOptions'
import { useTemplateWindowStyles } from './templateWindowStyles'
import type { ABTestSettings } from './useAbTests'

function launchReason({ templateAId, templateBId, generationsPerTemplate, maxDepth }: ABTestSettings): string | null {
  if (!templateAId || !templateBId || templateAId === templateBId) return 'Choisir deux templates différents.'
  if (!(generationsPerTemplate >= 1 && generationsPerTemplate <= 5)) return "Nombre d'essais : 1 à 5."
  if (!(maxDepth >= 1 && maxDepth <= 4)) return 'Profondeur : 1 à 4.'
  return null
}

/** Réglage d'un essai : les deux templates, le nombre de générations, la profondeur et le critère. */
export function ABTestForm({
  settings,
  options,
  busy,
  error,
  onChange,
  onLaunch,
}: {
  settings: ABTestSettings
  options: readonly TemplateOption[]
  busy: boolean
  error: string | null
  onChange: (patch: Partial<ABTestSettings>) => void
  onLaunch: () => void
}) {
  const { fieldStyle, numberFieldStyle, buttonStyle } = useTemplateWindowStyles()
  const select = (id: string) => ({ id, 'data-testid': id, style: fieldStyle })
  const number = (id: string, max: number) => ({
    id,
    'data-testid': id,
    type: 'number',
    min: 1,
    max,
    style: numberFieldStyle,
  })

  return (
    <>
      <TemplateLabelledField htmlFor="ab-test-template-a" label="Template A">
        <StyledSelect
          {...select('ab-test-template-a')}
          value={settings.templateAId}
          onChange={(event) => onChange({ templateAId: event.target.value })}
        >
          <TemplateOptions options={options} />
        </StyledSelect>
      </TemplateLabelledField>
      <TemplateLabelledField htmlFor="ab-test-template-b" label="Template B">
        <StyledSelect
          {...select('ab-test-template-b')}
          value={settings.templateBId}
          onChange={(event) => onChange({ templateBId: event.target.value })}
        >
          <TemplateOptions options={options} />
        </StyledSelect>
      </TemplateLabelledField>
      <TemplateLabelledField htmlFor="ab-test-n" label="Générations par template">
        <input
          {...number('ab-test-n', 5)}
          value={settings.generationsPerTemplate}
          onChange={(event) => onChange({ generationsPerTemplate: Number(event.target.value) })}
        />
      </TemplateLabelledField>
      <TemplateLabelledField htmlFor="ab-test-max-depth" label="Profondeur">
        <input
          {...number('ab-test-max-depth', 4)}
          value={settings.maxDepth}
          onChange={(event) => onChange({ maxDepth: Number(event.target.value) })}
        />
      </TemplateLabelledField>
      <TemplateLabelledField htmlFor="ab-test-winner-mode" label="Critère gagnant">
        <StyledSelect
          {...select('ab-test-winner-mode')}
          value={settings.winnerMode}
          onChange={(event) => onChange({ winnerMode: event.target.value as ABTestWinnerMode })}
        >
          <option value="score">Note du juge (IA)</option>
          <option value="score_thumbs">Pouces, puis note</option>
          <option value="score_cost">Coût, puis note</option>
        </StyledSelect>
      </TemplateLabelledField>
      <InactiveAction reason={busy ? null : launchReason(settings)}>
        <button
          type="button"
          data-testid="ab-test-launch-btn"
          disabled={busy}
          onClick={() => onLaunch()}
          className="dg-btn-primary"
          style={{
            width: '100%',
            minHeight: buttonStyle.minHeight,
            borderRadius: buttonStyle.borderRadius,
            fontSize: buttonStyle.fontSize,
          }}
        >
          Lancer
        </button>
      </InactiveAction>
      {error ? (
        <p data-testid="ab-test-error" style={{ margin: `${redesignSpacing.sm}px 0 0`, color: redesignState.error }}>
          {error}
        </p>
      ) : null}
    </>
  )
}
