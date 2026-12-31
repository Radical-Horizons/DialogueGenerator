import { theme } from '../../theme'
import type { ABTestWinnerMode } from '../../types/template'
import { InactiveAction } from '../shared/InactiveAction'
import { useAbTestChrome } from './abTestChrome'
import { TemplateOptions, type TemplateOption } from './TemplateOptions'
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
  const { fieldStyle, buttonStyle } = useAbTestChrome()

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
        <option value="score">Note du juge (IA)</option>
        <option value="score_thumbs">Pouces, puis note</option>
        <option value="score_cost">Coût, puis note</option>
      </select>
      <InactiveAction reason={busy ? null : launchReason(settings)}>
        <button
          type="button"
          data-testid="ab-test-launch-btn"
          disabled={busy}
          onClick={() => onLaunch()}
          style={{ ...buttonStyle, marginTop: 16, width: '100%', fontWeight: 600 }}
        >
          Lancer
        </button>
      </InactiveAction>
      {error ? (
        <p data-testid="ab-test-error" style={{ color: theme.text.primary }}>
          {error}
        </p>
      ) : null}
    </>
  )
}
