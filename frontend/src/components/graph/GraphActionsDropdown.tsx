import { memo, useLayoutEffect, useRef, useState } from 'react'
import { theme } from '../../theme'
import {
  GRAPH_TOOLBAR_DROPDOWN_MAX_HEIGHT,
  GRAPH_TOOLBAR_DROPDOWN_Z_INDEX,
} from './graphToolbarConstants'
import { graphToolbarChevronStyle, graphToolbarTextEntryStyle } from './graphToolbarTextEntry'
import { redesignShadow } from '../../theme/redesignTokens'

export interface GraphActionsDropdownProps {
  canEditGraph: boolean
  /** Si défini, contrôle l’ouverture du menu (ex. invité : export sans édition). */
  menuEnabled?: boolean
  isNarrow: boolean
  disabledReason?: string
  graphChromeTouch: React.CSSProperties
  buttonPadding: string
  buttonFontSizeRem: number
  groupGapRem: number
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
  /** `text` : entrée texte de la rangée 2e (sans bordure, zone tactile conservée). */
  triggerVariant?: 'default' | 'text'
  /**
   * Menu en position fixe, calé sous le déclencheur : la barre de vue d'une scène défile
   * sous 768 px (story 20.5, lot D) et couperait un menu en position absolue.
   */
  fixedMenu?: boolean
}

export const GraphActionsDropdown = memo(function GraphActionsDropdown({
  canEditGraph,
  menuEnabled,
  isNarrow,
  graphChromeTouch,
  buttonPadding,
  buttonFontSizeRem,
  actionsDropdownRef,
  actionsDropdownBtnRef,
  showActionsDropdown,
  setShowActionsDropdown,
  renderMenuItems,
  dropdownLabel = 'Actions',
  dropdownTestId = 'btn-actions-dropdown',
  dropdownTitle = 'Actions sur le graphe',
  triggerVariant = 'default',
  fixedMenu = false,
}: GraphActionsDropdownProps) {
  const isMenuEnabled = menuEnabled ?? canEditGraph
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
  const triggerStyle =
    triggerVariant === 'text'
      ? graphToolbarTextEntryStyle({
          touch: graphChromeTouch,
          disabled: !isMenuEnabled,
          active: showActionsDropdown,
        })
      : {
          ...graphChromeTouch,
          padding: buttonPadding,
          border: `1px solid ${theme.border.primary}`,
          borderRadius: '6px',
          backgroundColor: theme.button.default.background,
          color: theme.button.default.color,
          cursor: isMenuEnabled ? ('pointer' as const) : ('not-allowed' as const),
          opacity: isMenuEnabled ? 1 : 0.6,
          fontSize: `${buttonFontSizeRem}rem`,
          display: 'inline-flex' as const,
          alignItems: 'center' as const,
          gap: '0.35rem',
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
      <button
        ref={buttonRef}
        data-testid={dropdownTestId}
        type="button"
        aria-label={dropdownLabel}
        aria-haspopup="menu"
        aria-expanded={showActionsDropdown}
        onClick={() => isMenuEnabled && setShowActionsDropdown((v) => !v)}
        disabled={!isMenuEnabled}
        style={triggerStyle}
        title={dropdownTitle}
      >
        {isNarrow ? '⋯' : dropdownLabel}
        {!isNarrow && (
          <span style={triggerVariant === 'text' ? graphToolbarChevronStyle : { fontSize: '1.4rem' }}>
            ▾
          </span>
        )}
      </button>

      {showActionsDropdown && (
        <div
          ref={menuRef}
          role="menu"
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
            zIndex: GRAPH_TOOLBAR_DROPDOWN_Z_INDEX,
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
})

