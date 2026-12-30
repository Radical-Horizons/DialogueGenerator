/**
 * Bascule de lentille de la vue Graphe d'une scène (story 20.7 lot B, active depuis 20.9 lot B ;
 * board `Graphe`) : TEXTE · TECHNIQUE, puis « TOUCHE L ». La lentille vit dans `graphViewStore`
 * (`sceneLens`), gardée au rechargement ; L la bascule hors d'un champ (`SceneShell`).
 */
import type { CSSProperties } from 'react'
import { useSceneTargetHeight } from '../../hooks/useSceneBinderLayout'
import { useGraphViewStore, type SceneLens } from '../../store/graphViewStore'
import type { BarRoom } from './useBarRoom'
import { redesignControl, redesignFont, redesignSurface, redesignText } from '../../theme/redesignTokens'

const lensButtonStyle = (pressed: boolean, height: number, divided: boolean): CSSProperties => ({
  height,
  padding: '0 11px',
  borderStyle: 'solid',
  borderColor: redesignControl.border,
  borderWidth: divided ? '0 0 0 1px' : 0,
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.08em',
  background: pressed ? redesignSurface.nodeHeader : 'transparent',
  color: pressed ? redesignText.strong : redesignText.secondary,
  cursor: 'pointer',
})

const LENSES: Array<{ lens: SceneLens; label: string; title?: string }> = [
  { lens: 'texte', label: 'TEXTE' },
  { lens: 'technique', label: 'TECHNIQUE', title: 'Affiche identifiants, étiquettes, conditions et effets.' },
]

/** Le rappel de la touche cède le premier ; à l'étroit, TECHNIQUE reste seule et se referme d'un second clic. */
export function SceneLensToggle({ room = 'wide' }: { room?: BarRoom }) {
  const narrow = room === 'small'
  const current = useGraphViewStore((s) => s.sceneLens)
  const setSceneLens = useGraphViewStore((s) => s.setSceneLens)
  const height = useSceneTargetHeight(28) - 2
  return (
    <div
      role="group"
      aria-label="Lentille"
      data-testid="scene-lens-toggle"
      style={{ display: 'flex', alignItems: 'center', gap: 9, flex: 'none' }}
    >
      <div
        style={{
          display: 'flex',
          border: `1px solid ${redesignControl.border}`,
          borderRadius: 6,
          overflow: 'hidden',
        }}
      >
        {LENSES.filter(({ lens }) => !narrow || lens === 'technique').map(({ lens, label, title }, index) => (
          <button
            key={lens}
            type="button"
            aria-pressed={current === lens}
            title={title}
            aria-description={title}
            onClick={() => setSceneLens(narrow && current === lens ? 'texte' : lens)}
            style={lensButtonStyle(current === lens, height, index > 0)}
          >
            {label}
          </button>
        ))}
      </div>
      {room === 'wide' && (
        <span
          style={{
            fontFamily: redesignFont.mono,
            fontSize: '10px',
            letterSpacing: '0.05em',
            color: redesignText.label,
            whiteSpace: 'nowrap',
          }}
        >
          TOUCHE L
        </span>
      )}
    </div>
  )
}
