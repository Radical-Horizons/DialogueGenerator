/**
 * Pastille de compte et son menu (mot de passe, Administration, Déconnexion), ou
 * « Connexion » pour un invité. Partagé par l'en-tête de `/` et celui de la scène (20.5).
 */
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { selectIsActiveAdmin } from '../../store/authSelectors'
import { useAuthStore } from '../../store/authStore'
import { ChangePasswordModal } from '../auth/ChangePasswordModal'
import { LOGIN_PATH, useLoginReturn } from '../auth/loginReturn'
import { theme } from '../../theme'
import { remSize } from '../../theme/uiTypography'
import {
  redesignControl,
  redesignFont,
  redesignRadius,
  redesignShadow,
  redesignSpacing,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import { layer } from '../../theme/layers'
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import { moveMenuFocus } from '../../utils/menuKeyboard'

export interface AccountMenuProps {
  /**
   * `header` : pastille cerclée de l'écran 1c ; `scene` : pastille pleine 27 px du board
   * `Main` (« CONNEXION » en mono pour l'invité).
   */
  variant?: 'header' | 'scene'
}

const menuItemStyle: CSSProperties = {
  minHeight: TOUCH_TARGET_MIN_PX,
  padding: '0.5rem 0.75rem',
  fontSize: remSize('body'),
  borderRadius: redesignRadius.control,
  cursor: 'pointer',
}

export function AccountMenu({ variant = 'header' }: AccountMenuProps) {
  const { user, isAuthenticated, logout } = useAuthStore()
  const navigate = useNavigate()
  const loginReturn = useLoginReturn()
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false)
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isUserMenuOpen) return
    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus()
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setIsUserMenuOpen(false)
    }
    // Phase de capture : React Flow arrête la propagation des clics du graphe.
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [isUserMenuOpen])

  const closeMenu = () => {
    setIsUserMenuOpen(false)
    triggerRef.current?.focus()
  }

  const onMenuKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    // Les raccourcis de la page ne jouent pas derrière un menu ouvert.
    event.stopPropagation()
    if (event.key === 'Escape') {
      event.preventDefault()
      closeMenu()
      return
    }
    // Sans `preventDefault` : la tabulation repart du bouton du menu.
    if (event.key === 'Tab') {
      closeMenu()
      return
    }
    moveMenuFocus(event)
  }

  const isScene = variant === 'scene'

  if (!(isAuthenticated && user && user.role !== 'guest')) {
    return (
      <button
        type="button"
        data-testid="header-login-button"
        onClick={() => navigate(LOGIN_PATH, { state: loginReturn })}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: TOUCH_TARGET_MIN_PX,
          minWidth: TOUCH_TARGET_MIN_PX,
          boxSizing: 'border-box',
          padding: 0,
          backgroundColor: 'transparent',
          border: 'none',
          cursor: 'pointer',
          fontFamily: redesignFont.mono,
          fontSize: isScene ? '10px' : '10.5px',
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          color: isScene ? redesignText.body : redesignText.label,
          whiteSpace: 'nowrap',
        }}
      >
        {isScene ? (
          'Connexion'
        ) : (
          /* Bouton secondaire : l'écran a déjà son bouton plein (Générer). La cible
             tactile reste celle du conteneur, le contour ne dessine que 30 px. */
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              height: 30,
              padding: `0 ${redesignSpacing.md}px`,
              border: `1px solid ${theme.button.default.border}`,
              borderRadius: redesignRadius.control,
              fontFamily: redesignFont.sans,
              fontSize: '13px',
              fontWeight: 500,
              letterSpacing: 0,
              textTransform: 'none',
              color: redesignText.body,
            }}
          >
            Connexion
          </span>
        )}
      </button>
    )
  }

  const entries = [
    ...(selectIsActiveAdmin({ user })
      ? [{ label: 'Administration', onSelect: () => navigate('/admin') }]
      : []),
    { label: 'Changer mon mot de passe', onSelect: () => setIsChangePasswordOpen(true) },
    { label: 'Déconnexion', onSelect: () => void logout() },
  ]

  const initial = user.username ? user.username.charAt(0).toUpperCase() : '?'
  const triggerStyle: CSSProperties = isScene
    ? {
        // Board `Main` : pastille pleine 27 px ; la cible tactile garde 44 px autour.
        width: TOUCH_TARGET_MIN_PX,
        height: TOUCH_TARGET_MIN_PX,
        padding: 0,
        border: 'none',
        background: 'transparent',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'flex-end',
      }
    : {
        // Écran 1c : pastille cerclée, initiale à l'accent — le seul
        // aplat bleu de l'écran reste le bouton Générer.
        width: TOUCH_TARGET_MIN_PX,
        height: TOUCH_TARGET_MIN_PX,
        borderRadius: '50%',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: '11.5px',
        fontWeight: 600,
      }

  return (
    <div ref={rootRef} style={{ position: 'relative', display: 'inline-block' }}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setIsUserMenuOpen((open) => !open)}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown') return
          event.preventDefault()
          event.stopPropagation()
          setIsUserMenuOpen(true)
        }}
        aria-label={`Menu utilisateur ${user.username}`}
        aria-expanded={isUserMenuOpen}
        aria-haspopup="menu"
        className={isScene ? undefined : 'dg-account-trigger'}
        style={triggerStyle}
        title={user.username}
      >
        {isScene ? (
          <span
            aria-hidden
            style={{
              width: 27,
              height: 27,
              borderRadius: redesignRadius.chip,
              background: redesignSurface.nodeHeader,
              border: isUserMenuOpen ? `1px solid ${redesignControl.border}` : 'none',
              boxSizing: 'border-box',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: redesignFont.mono,
              fontSize: '11px',
              color: redesignText.body,
            }}
          >
            {initial}
          </span>
        ) : (
          initial
        )}
      </button>
      {isUserMenuOpen && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 0.5rem)',
            right: 0,
            backgroundColor: theme.background.panel,
            border: `1px solid ${theme.border.primary}`,
            borderRadius: '8px',
            boxShadow: `0 4px 12px ${redesignShadow.a30}`,
            zIndex: layer.popover,
            minWidth: '200px',
            padding: '0.75rem',
          }}
        >
          <div
            style={{
              padding: '0.5rem 0.75rem',
              borderBottom: `1px solid ${theme.border.primary}`,
              marginBottom: '0.5rem',
            }}
          >
            <div style={{ color: theme.text.secondary, fontSize: remSize('small'), marginBottom: '0.25rem' }}>
              Connecté en tant que
            </div>
            <div style={{ color: theme.text.primary, fontSize: remSize('body'), fontWeight: 'bold' }}>
              {user.username}
            </div>
          </div>
          <div ref={menuRef} role="menu" aria-label="Compte" onKeyDown={onMenuKeyDown}>
            {entries.map((entry) => (
              <button
                key={entry.label}
                type="button"
                role="menuitem"
                tabIndex={-1}
                className="dg-menu-item"
                onClick={() => {
                  closeMenu()
                  entry.onSelect()
                }}
                style={menuItemStyle}
              >
                {entry.label}
              </button>
            ))}
          </div>
        </div>
      )}
      <ChangePasswordModal
        isOpen={isChangePasswordOpen}
        onClose={() => setIsChangePasswordOpen(false)}
      />
    </div>
  )
}
