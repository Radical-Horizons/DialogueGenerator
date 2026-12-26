import { useSceneTouchTargets } from '../../hooks/useSceneBinderLayout'
import { SCENE_TOUCH_TARGET_PX } from '../../constants'
import { redesignText } from '../../theme/redesignTokens'
import { CHIP_PADDING_X } from './sceneStyles'

/**
 * « × » d'une puce de la fiche de scène ; `label` dit ce qui est retiré. Au doigt, la cible va
 * jusqu'au bord de la puce, dont elle reprend la marge.
 */
export function SceneRemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  const touch = useSceneTouchTargets()
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      style={{
        border: 'none',
        background: 'transparent',
        color: redesignText.label,
        cursor: 'pointer',
        padding: '0 2px',
        fontSize: '14px',
        lineHeight: 1,
        ...(touch && { width: SCENE_TOUCH_TARGET_PX, height: SCENE_TOUCH_TARGET_PX, marginRight: -CHIP_PADDING_X }),
      }}
    >
      ×
    </button>
  )
}
