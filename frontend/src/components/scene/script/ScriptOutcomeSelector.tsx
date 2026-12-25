/** Sélecteur d'issue sous la réponse suivie qui porte un test (board `Main`) ; 44 px au téléphone et au doigt. */
import { redesignPalette, redesignState, redesignSurface, redesignText } from '../../../theme/redesignTokens'
import { SCRIPT_OUTCOME_LABELS, type ScriptOutcome } from '../../../utils/scriptPath'
import { monoText } from './scriptModel'
import { useTouchDensity } from '../choiceRowGestures'
import { useScenePhone } from '../../../hooks/useSceneBinderLayout'
import { SCENE_TOUCH_TARGET_PX } from '../shell/binderStyles'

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
  const phoneWidth = useScenePhone()
  const coarse = useTouchDensity()
  const phone = phoneWidth || coarse
  return (
    <div
      role="group"
      aria-label="Issue du test à suivre"
      style={{ display: 'flex', flexWrap: 'wrap', gap: 5, padding: phone ? '0 10px 11px 43px' : '0 12px 12px 47px' }}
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
              height: phone ? SCENE_TOUCH_TARGET_PX : 24,
              padding: phone ? '0 11px' : '0 9px',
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
