import { theme } from '../../theme'
import { redesignText } from '../../theme/redesignTokens'
import type { ABTestWinnerMode } from '../../types/template'
import { useAbTestChrome } from './abTestChrome'
import { TemplateOptions, type TemplateOption } from './TemplateOptions'
import type { ABTestSettings } from './useAbTests'

/** Réglage d'un essai : les deux templates, le nombre de générations, la profondeur et le critère. */
export function ABTestForm({
  settings,
  options,
  busy,
  readOnly,
  error,
  onChange,
  onLaunch,
}: {
  settings: ABTestSettings
  options: readonly TemplateOption[]
  busy: boolean
  readOnly: boolean
  error: string | null
  onChange: (patch: Partial<ABTestSettings>) => void
  onLaunch: () => void
}) {
  const { fieldStyle, buttonStyle } = useAbTestChrome()
  const { templateAId, templateBId, generationsPerTemplate, maxDepth } = settings
  const canLaunch = Boolean(
    templateAId &&
      templateBId &&
      templateAId !== templateBId &&
      !busy &&
      generationsPerTemplate >= 1 &&
      generationsPerTemplate <= 5 &&
      maxDepth >= 1 &&
      maxDepth <= 4,
  )

  return (
    <>
      <label htmlFor="ab-test-template-a" style={{ display: 'block', marginBottom: 4 }}>
        Template A
      </label>
      <select
        id="ab-test-template-a"
        data-testid="ab-test-template-a"
        value={settings.templateAId}
        onChange={(event) => onChange({ templateAId: event.target.value })}
        style={fieldStyle}
      >
        <TemplateOptions options={options} />
      </select>
      <label
        htmlFor="ab-test-template-b"
        style={{ display: 'block', marginTop: 12, marginBottom: 4 }}
      >
        Template B
      </label>
      <select
        id="ab-test-template-b"
        data-testid="ab-test-template-b"
        value={settings.templateBId}
        onChange={(event) => onChange({ templateBId: event.target.value })}
        style={fieldStyle}
      >
        <TemplateOptions options={options} />
      </select>
      <label htmlFor="ab-test-n" style={{ display: 'block', marginTop: 12, marginBottom: 4 }}>
        Générations par template
      </label>
      <input
        id="ab-test-n"
        data-testid="ab-test-n"
        type="number"
        min={1}
        max={5}
        value={settings.generationsPerTemplate}
        onChange={(event) => onChange({ generationsPerTemplate: Number(event.target.value) })}
        style={fieldStyle}
      />
      <label
        htmlFor="ab-test-max-depth"
        style={{ display: 'block', marginTop: 12, marginBottom: 4 }}
      >
        Profondeur
      </label>
      <input
        id="ab-test-max-depth"
        data-testid="ab-test-max-depth"
        type="number"
        min={1}
        max={4}
        value={settings.maxDepth}
        onChange={(event) => onChange({ maxDepth: Number(event.target.value) })}
        style={fieldStyle}
      />
      <label
        htmlFor="ab-test-winner-mode"
        style={{ display: 'block', marginTop: 12, marginBottom: 4 }}
      >
        Critère gagnant
      </label>
      <select
        id="ab-test-winner-mode"
        data-testid="ab-test-winner-mode"
        value={settings.winnerMode}
        onChange={(event) => onChange({ winnerMode: event.target.value as ABTestWinnerMode })}
        style={fieldStyle}
      >
        <option value="score">Score juge</option>
        <option value="score_thumbs">Pouces puis score</option>
        <option value="score_cost">Coût puis score</option>
      </select>
      {readOnly ? (
        <p data-testid="ab-test-guest" style={{ marginTop: 16, color: redesignText.secondary }}>
          Lecture seule : lancer un essai demande un compte.
        </p>
      ) : (
        <button
          type="button"
          data-testid="ab-test-launch-btn"
          disabled={!canLaunch}
          onClick={() => onLaunch()}
          style={{ ...buttonStyle, marginTop: 16, width: '100%', fontWeight: 600 }}
        >
          Lancer
        </button>
      )}
      {error ? (
        <p data-testid="ab-test-error" style={{ color: theme.text.primary }}>
          {error}
        </p>
      ) : null}
    </>
  )
}
