import type { SceneHomeView } from '../../../../store/sceneHomeStore'
import { redesignControl, redesignFont, redesignSurface, redesignText } from '../../../../theme/redesignTokens'

const VIEW_LABELS: Array<[SceneHomeView, string]> = [
  ['couvertures', 'COUVERTURES'],
  ['liste', 'LISTE'],
]

/** Groupe « Affichage » du board `Ambiance` (l. 217–220) : COUVERTURES | LISTE. */
export function SceneHomeViewToggle({
  view,
  compact,
  onChange,
}: {
  view: SceneHomeView
  compact: boolean
  onChange: (view: SceneHomeView) => void
}) {
  return (
    <div
      role="group"
      aria-label="Affichage"
      data-testid="scene-home-view"
      style={{ display: 'flex', border: `1px solid ${redesignControl.border}`, borderRadius: 6, overflow: 'hidden' }}
    >
      {VIEW_LABELS.map(([value, label], index) => {
        const on = view === value
        return (
          <button
            key={value}
            type="button"
            aria-pressed={on}
            data-testid={`scene-home-view-${value}`}
            onClick={() => onChange(value)}
            style={{
              height: compact ? 44 : 30,
              padding: '0 11px',
              border: 'none',
              borderLeft: index === 0 ? 'none' : `1px solid ${redesignControl.border}`,
              background: on ? redesignSurface.nodeHeader : 'transparent',
              color: on ? redesignText.strong : redesignText.secondary,
              fontFamily: redesignFont.mono,
              fontSize: '10px',
              letterSpacing: '0.08em',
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
