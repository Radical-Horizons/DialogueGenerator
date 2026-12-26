import type { KeyboardEvent } from 'react'
import { useScenePhone } from '../../hooks/useSceneBinderLayout'
import { redesignAccent, redesignRadius, redesignSurface } from '../../theme/redesignTokens'
import {
  TINT_KEYS,
  TINT_LABELS,
  TINT_NAMES,
  chosenPlaceTint,
  placeTint,
  tintAccent,
  type TintKey,
} from '../../utils/sceneAmbiance'
import type { SceneSheet } from '../../utils/sceneSheet'
import { monoLabel, rowLabel, rowStyle } from './sceneStyles'

/**
 * Teinte du lieu (story 20.20, R22-A6) : huit pastilles en radiogroupe sous le lieu. La teinte
 * affichée est cochée, choisie ou tirée du nom ; un clic l'écrit dans la fiche (`place.tint`).
 */
export function PlaceTintPicker({
  place,
  onPick,
}: {
  place: NonNullable<SceneSheet['place']>
  onPick: (tint: TintKey) => void
}) {
  const shown = placeTint(place)
  const chosen = chosenPlaceTint(place)
  const phone = useScenePhone()
  const size = phone ? 44 : 28
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0
    if (step === 0) return
    event.preventDefault()
    const from = TINT_KEYS.indexOf(shown ?? TINT_KEYS[0])
    const next = TINT_KEYS[(from + step + TINT_KEYS.length) % TINT_KEYS.length]
    onPick(next)
    event.currentTarget.querySelector<HTMLButtonElement>(`[data-tint="${next}"]`)?.focus()
  }
  return (
    <div style={rowStyle}>
      <span id="scene-sheet-tint-label" style={rowLabel}>
        Teinte
      </span>
      <div
        role="radiogroup"
        aria-labelledby="scene-sheet-tint-label"
        data-testid="scene-sheet-tints"
        onKeyDown={onKeyDown}
        style={{ display: 'inline-flex', alignItems: 'center', gap: phone ? 0 : 5 }}
      >
        {TINT_KEYS.map((tint) => {
          const on = tint === shown
          return (
            <button
              key={tint}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={TINT_LABELS[tint]}
              title={TINT_LABELS[tint]}
              data-tint={tint}
              tabIndex={on ? 0 : -1}
              onClick={() => onPick(tint)}
              style={{
                width: size,
                height: size,
                padding: 0,
                border: 'none',
                background: 'transparent',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                flex: 'none',
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: redesignRadius.chip,
                  background: tintAccent(tint),
                  boxShadow: on ? `0 0 0 2px ${redesignSurface.base}, 0 0 0 3.5px ${redesignAccent.base}` : 'none',
                }}
              />
            </button>
          )
        })}
      </div>
      <span data-testid="scene-sheet-tint-state" style={monoLabel}>
        {shown ? `${TINT_NAMES[shown]}${chosen ? '' : ' · TIRÉE DU NOM DU LIEU'}` : ''}
      </span>
    </div>
  )
}
