/** Sélecteur d'issue sous la réponse suivie qui porte un test (board `Main`). */
import { redesignPalette, redesignState, redesignSurface, redesignText } from '../../../theme/redesignTokens'
import { SCRIPT_OUTCOME_LABELS, type ScriptOutcome } from '../../../utils/scriptPath'
import { monoText } from './scriptModel'

const OUTCOME_COLORS = [
  redesignState.error,
  redesignState.error,
  redesignState.ok,
  redesignState.criticalSuccess,
] as const

export function ScriptOutcomeSelector({
  outcome,
  onPick,
}: {
  outcome: ScriptOutcome
  onPick: (outcome: ScriptOutcome) => void
}) {
  return (
    <div
      role="group"
      aria-label="Issue du test à suivre"
      style={{ display: 'flex', flexWrap: 'wrap', gap: 5, padding: '0 12px 12px 47px' }}
    >
      {SCRIPT_OUTCOME_LABELS.map((label, index) => {
        const on = index === outcome
        const color = OUTCOME_COLORS[index]
        return (
          <button
            key={label}
            type="button"
            aria-pressed={on}
            data-script-outcome
            onClick={(event) => {
              event.stopPropagation()
              onPick(index as ScriptOutcome)
            }}
            style={{
              ...monoText(),
              height: 24,
              padding: '0 9px',
              borderRadius: 99,
              border: `1px solid ${on ? color : redesignPalette.border}`,
              background: on ? redesignSurface.nodeHeader : 'transparent',
              color: on ? redesignText.strong : color,
              cursor: 'pointer',
            }}
          >
            {label}
          </button>
        )
      })}
    </div>
  )
}
