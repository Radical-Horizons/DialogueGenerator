/**
 * Pastille de compte et son menu (mot de passe, Administration, Déconnexion), ou
 * « Connexion » pour un invité. Partagé par l'en-tête de `/` et celui de la scène (20.5).
 */
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuthStore } from '../../store/authStore'
import { ChangePasswordModal } from '../auth/ChangePasswordModal'
import { theme } from '../../theme'
import { remSize } from '../../theme/uiTypography'
import {
  redesignAccent,
  redesignControl,
  redesignFont,
  redesignRadius,
  redesignShadow,
  redesignSpacing,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import { TOUCH_TARGET_MIN_PX } from '../../constants'

export interface AccountMenuProps {
  /**
   * `header` : pastille cerclée de l'écran 1c ; `scene` : pastille pleine 27 px du board
   * `Main` (« CONNEXION » en mono pour l'invité).
   */
  variant?: 'header' | 'scene'
}

const menuItemStyle: CSSProperties = {
  width: '100%',
  minHeight: TOUCH_TARGET_MIN_PX,
  marginBottom: '0.5rem',
  padding: '0.5rem 0.75rem',
  fontSize: remSize('body'),
  backgroundColor: theme.button.default.background,
  color: theme.button.default.color,
  border: `1px solid ${theme.border.primary}`,
  borderRadius: '4px',
  cursor: 'pointer',
  textAlign: 'left',
}

export function AccountMenu({ variant = 'header' }: AccountMenuProps) {
  const { user, isAuthenticated, logout } = useAuthStore()
  const navigate = useNavigate()
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false)
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false)
  const userMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleClickOutside = (event: Event) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setIsUserMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('pointerdown', handleClickOutside)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('pointerdown', handleClickOutside)
    }
  }, [])

  const isScene = variant === 'scene'

  if (!(isAuthenticated && user && user.role !== 'guest')) {
    return (
      <button
        type="button"
        data-testid="header-login-button"
        onClick={() => navigate('/login')}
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
        backgroundColor: 'transparent',
        color: redesignAccent.base,
        border: `1px solid ${theme.button.default.border}`,
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: '11.5px',
        fontWeight: 600,
        transition: 'border-color var(--dg-motion-base, 160ms)',
      }

  return (
    <div ref={userMenuRef} style={{ position: 'relative', display: 'inline-block' }}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          setIsUserMenuOpen(!isUserMenuOpen)
        }}
        aria-label={`Menu utilisateur ${user.username}`}
        aria-expanded={isUserMenuOpen}
        aria-haspopup="menu"
        style={triggerStyle}
        onMouseEnter={
          isScene
            ? undefined
            : (e) => {
                e.currentTarget.style.borderColor = redesignAccent.base
              }
        }
        onMouseLeave={
          isScene
            ? undefined
            : (e) => {
                if (!isUserMenuOpen) {
                  e.currentTarget.style.borderColor = theme.button.default.border
                }
              }
        }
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
            zIndex: 1000,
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
          {user.role === 'admin' && user.is_active && (
            <button
              onClick={(event) => {
                event.stopPropagation()
                setIsUserMenuOpen(false)
                navigate('/admin')
              }}
              style={menuItemStyle}
            >
              Administration
            </button>
          )}
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation()
              setIsUserMenuOpen(false)
              setIsChangePasswordOpen(true)
            }}
            style={menuItemStyle}
          >
            Changer mon mot de passe
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation()
              setIsUserMenuOpen(false)
              void logout()
            }}
            style={{ ...menuItemStyle, minHeight: undefined, marginBottom: 0 }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = theme.background.secondary
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = theme.button.default.background
            }}
          >
            Déconnexion
          </button>
        </div>
      )}
      <ChangePasswordModal
        isOpen={isChangePasswordOpen}
        onClose={() => setIsChangePasswordOpen(false)}
      />
    </div>
  )
}
