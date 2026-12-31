/**
 * Menu contextuel pour le fond (pane) du graphe — clic droit sur zone vide.
 * Story 2.12 (FR33), AC #3, #4, #5.
 */
import { useCallback } from 'react'
import { theme } from '../../theme'
import { redesignShadow } from '../../theme/redesignTokens'
import { layer } from '../../theme/layers'
import { useReadOnlyReason } from '../../hooks/useSceneReadOnly'
import { InactiveAction } from '../shared/InactiveAction'

interface PaneContextMenuProps {
  top: number
  left: number
  onCreateNode: () => void
  onAutoLayout: () => void
  onClose: () => void
}

const MENU_ITEM_SIZE = { padding: '8px 12px', fontSize: '0.9rem' } as const

export function PaneContextMenu({
  top,
  left,
  onCreateNode,
  onAutoLayout,
  onClose,
}: PaneContextMenuProps) {
  const readOnlyReason = useReadOnlyReason()
  const handleCreateNode = useCallback(() => {
    onCreateNode()
    onClose()
  }, [onCreateNode, onClose])

  const handleAutoLayout = useCallback(() => {
    onAutoLayout()
    onClose()
  }, [onAutoLayout, onClose])

  return (
    <div
      role="menu"
      aria-label="Actions sur le graphe"
      style={{
        position: 'fixed',
        top,
        left,
        zIndex: layer.dialog,
        backgroundColor: theme.background.panel,
        border: `1px solid ${theme.border.primary}`,
        borderRadius: '4px',
        boxShadow: `0 4px 12px ${redesignShadow.a50}`,
        padding: '4px 0',
        minWidth: '160px',
      }}
    >
      <InactiveAction reason={readOnlyReason}>
        <button
          type="button"
          role="menuitem"
          onClick={(e) => {
            e.stopPropagation()
            handleCreateNode()
          }}
          className="dg-menu-item"
          style={MENU_ITEM_SIZE}
        >
          <span>Nouvelle réplique</span>
        </button>
      </InactiveAction>
      <InactiveAction reason={readOnlyReason}>
        <button
          type="button"
          role="menuitem"
          onClick={(e) => {
            e.stopPropagation()
            handleAutoLayout()
          }}
          className="dg-menu-item"
          style={MENU_ITEM_SIZE}
        >
          <span>Disposer les répliques</span>
        </button>
      </InactiveAction>
    </div>
  )
}
