/** ↶ ↷ de la barre de vue d'une scène : boutons cadrés de 28 px (board `Graphe`), 44 sous 1024 px et au doigt.
 * Rien à annuler : `aria-disabled`, pour que le nom se lise encore au clavier (`IconNames`). */
import { redesignControl, redesignRadius, redesignText } from '../../theme/redesignTokens'
import { useSceneTargetHeight } from '../../hooks/useSceneBinderLayout'

interface GraphToolbarUndoRedoButtonsProps {
  canUndoNow: boolean
  canRedoNow: boolean
  undo: () => void
  redo: () => void
}

export function GraphToolbarUndoRedoButtons({
  canUndoNow,
  canRedoNow,
  undo,
  redo,
}: GraphToolbarUndoRedoButtonsProps) {
  const size = useSceneTargetHeight(28)
  const style = (enabled: boolean) =>
    ({
      width: size,
      height: size,
      padding: 0,
      border: `1px solid ${redesignControl.border}`,
      borderRadius: redesignRadius.control,
      background: 'transparent',
      color: enabled ? redesignText.body : redesignControl.disabledGlyph,
      fontSize: '14px',
      lineHeight: 1,
      cursor: enabled ? 'pointer' : 'not-allowed',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
    }) as const
  return (
    <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
      <button
        type="button"
        data-testid="btn-undo"
        onClick={() => canUndoNow && undo()}
        aria-disabled={!canUndoNow}
        style={style(canUndoNow)}
        aria-label="Annuler CTRL+Z"
      >
        <span aria-hidden>↶</span>
      </button>
      <button
        type="button"
        data-testid="btn-redo"
        onClick={() => canRedoNow && redo()}
        aria-disabled={!canRedoNow}
        style={style(canRedoNow)}
        aria-label="Rétablir CTRL+Y"
      >
        <span aria-hidden>↷</span>
      </button>
    </div>
  )
}
