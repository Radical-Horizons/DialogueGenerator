/** ↶ ↷ de la barre de vue d'une scène : boutons cadrés de 28 px (board `Graphe`), 44 au téléphone. */
import { redesignControl, redesignRadius, redesignText } from '../../theme/redesignTokens'
import { useScenePhone } from '../scene/shell/useSceneBinderLayout'
import { SCENE_TOUCH_TARGET_PX } from '../scene/shell/binderStyles'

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
  const size = useScenePhone() ? SCENE_TOUCH_TARGET_PX : 28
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
        onClick={() => undo()}
        disabled={!canUndoNow}
        style={style(canUndoNow)}
        title="Annuler (CTRL+Z)"
        aria-label="Annuler CTRL+Z"
      >
        <span aria-hidden>↶</span>
      </button>
      <button
        type="button"
        data-testid="btn-redo"
        onClick={() => redo()}
        disabled={!canRedoNow}
        style={style(canRedoNow)}
        title="Rétablir (CTRL+Y)"
        aria-label="Rétablir CTRL+Y"
      >
        <span aria-hidden>↷</span>
      </button>
    </div>
  )
}
