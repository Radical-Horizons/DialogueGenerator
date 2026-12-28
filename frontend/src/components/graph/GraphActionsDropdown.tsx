import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { theme } from '../../theme'
import {
  GRAPH_TOOLBAR_DROPDOWN_MAX_HEIGHT,
} from './graphToolbarConstants'
import { graphToolbarChevronStyle, graphToolbarTextEntryStyle } from './graphToolbarTextEntry'
import { redesignShadow } from '../../theme/redesignTokens'
import { layer } from '../../theme/layers'
import { useEscapeLayer } from '../../hooks/useEscapeLayer'
import { moveMenuFocus } from '../../utils/menuKeyboard'
import { InactiveAction } from '../shared/InactiveAction'

interface GraphActionsDropdownProps {
  /** Pourquoi le menu ne s'ouvre pas ; `null` : il s'ouvre. */
  blockedReason: string | null
  actionsDropdownRef: React.RefObject<HTMLDivElement>
  actionsDropdownBtnRef?: React.RefObject<HTMLButtonElement>
  showActionsDropdown: boolean
  setShowActionsDropdown: (next: boolean | ((v: boolean) => boolean)) => void
  renderMenuItems: () => React.ReactNode
  /** Libellé du déclencheur (défaut : Actions). */
  dropdownLabel?: string
  /** data-testid du déclencheur. */
  dropdownTestId?: string
  /** title / aria-label du déclencheur. */
  dropdownTitle?: string
  /**
   * Menu en position fixe, calé sous le déclencheur : la barre de vue d'une scène défile
   * sous 768 px (story 20.5, lot D) et couperait un menu en position absolue.
   */
  fixedMenu?: boolean
}

export function GraphActionsDropdown({
  blockedReason,
  actionsDropdownRef,
  actionsDropdownBtnRef,
  showActionsDropdown,
  setShowActionsDropdown,
  renderMenuItems,
  dropdownLabel = 'Actions',
  dropdownTestId = 'btn-actions-dropdown',
  dropdownTitle = 'Actions sur le graphe',
  fixedMenu = false,
}: GraphActionsDropdownProps) {
  const ownButtonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const buttonRef = actionsDropdownBtnRef ?? ownButtonRef
  const [fixedAnchor, setFixedAnchor] = useState<{ top: number; right: number } | null>(null)
  useLayoutEffect(() => {
    if (!fixedMenu || !showActionsDropdown) return
    const rect = buttonRef.current?.getBoundingClientRect()
    if (!rect) return
    // Bord droit du menu sur celui du bouton, sans sortir de la fenêtre (menu de 220 px).
    const right = Math.max(9, Math.min(window.innerWidth - rect.right, window.innerWidth - 220 - 9))
    setFixedAnchor({ top: rect.bottom + 4, right })
  }, [fixedMenu, showActionsDropdown, buttonRef])
  // Position calculée à l'ouverture : un défilement (la barre de vue, en capture) ou un
  // redimensionnement la rendrait fausse, le menu se ferme.
  useLayoutEffect(() => {
    if (!fixedMenu || !showActionsDropdown) return
    const close = (event: Event) => {
      if (event.type === 'scroll' && menuRef.current?.contains(event.target as Node)) return
      setShowActionsDropdown(false)
    }
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [fixedMenu, showActionsDropdown, setShowActionsDropdown])
  // Le focus suit la position : un menu pas encore calé ferait défiler la barre de vue.
  const placed = showActionsDropdown && (!fixedMenu || fixedAnchor !== null)
  useLayoutEffect(() => {
    if (placed) menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true })
  }, [placed])
  useEscapeLayer(showActionsDropdown, () => {
    setShowActionsDropdown(false)
    buttonRef.current?.focus()
  })
  const onMenuKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    moveMenuFocus(event)
    // TAB quitte le menu depuis son bouton : le focus va au contrôle qui le suit.
    if (event.key === 'Tab') {
      setShowActionsDropdown(false)
      buttonRef.current?.focus()
    }
  }
  return (
    <div
      ref={actionsDropdownRef}
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
      }}
    >
      <InactiveAction reason={blockedReason}>
        <button
          ref={buttonRef}
          data-testid={dropdownTestId}
          type="button"
          aria-label={dropdownLabel}
          aria-haspopup="menu"
          aria-expanded={showActionsDropdown}
          onClick={() => setShowActionsDropdown((v) => !v)}
          style={graphToolbarTextEntryStyle({ disabled: blockedReason !== null, active: showActionsDropdown })}
          title={dropdownTitle}
        >
          {dropdownLabel}
          <span style={graphToolbarChevronStyle}>▾</span>
        </button>
      </InactiveAction>

      {showActionsDropdown && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={dropdownLabel}
          onKeyDown={onMenuKeyDown}
          style={{
            ...(fixedMenu && fixedAnchor
              ? { position: 'fixed' as const, top: fixedAnchor.top, right: fixedAnchor.right }
              : { position: 'absolute' as const, top: '100%', right: 0, marginTop: '4px' }),
            minWidth: '220px',
            maxWidth: 'calc(100vw - 18px)',
            backgroundColor: theme.background.tertiary,
            border: `1px solid ${theme.border.primary}`,
            borderRadius: '8px',
            boxShadow: `0 4px 12px ${redesignShadow.a25}`,
            zIndex: layer.toolMenu,
            maxHeight: GRAPH_TOOLBAR_DROPDOWN_MAX_HEIGHT,
            overflowY: 'auto',
            overflowX: 'hidden',
          }}
        >
          {renderMenuItems()}
        </div>
      )}
    </div>
  )
}
