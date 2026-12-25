/**
 * Composant Header avec authentification et barre de recherche.
 */
import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { useAuthStore } from '../../store/authStore'
import { useCommandPalette } from '../../hooks/useCommandPalette'
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts'
import { settingsHref } from '../../utils/settingsModel'
import { HelpLink } from '../help/HelpLink'
import { useOpenSettings } from '../../hooks/useOpenSettings'
import { AccountMenu } from './AccountMenu'
import { theme } from '../../theme'
import { redesignAccent, redesignFont, redesignText } from '../../theme/redesignTokens'
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import { formatShortcut } from '../../utils/platformShortcut'

/**
 * Libellé de la barre supérieure (écran 1c) : mono, capitales, sans contour.
 * La cible de touche reste à `TOUCH_TARGET_MIN_PX` via le padding vertical,
 * sans que le contrôle se voie pour autant.
 */
const headerMonoLinkStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  // FR119 : le libellé est discret, la cible reste tactile.
  minHeight: TOUCH_TARGET_MIN_PX,
  minWidth: TOUCH_TARGET_MIN_PX,
  boxSizing: 'border-box',
  padding: '0 0.25rem',
  backgroundColor: 'transparent',
  border: 'none',
  cursor: 'pointer',
  fontFamily: redesignFont.mono,
  fontSize: '10.5px',
  letterSpacing: '0.08em',
  textTransform: 'uppercase',
  color: redesignText.label,
  whiteSpace: 'nowrap',
}

export function Header() {
  const { user, isAuthenticated } = useAuthStore()
  const commandPalette = useCommandPalette()
  const { openSettings } = useOpenSettings()
  // Même règle que la pastille de compte : sans session écrivain, pas de réglages.
  const canOpenSettings = Boolean(isAuthenticated && user && user.role !== 'guest')
  useKeyboardShortcuts(
    [
      {
        key: 'ctrl+k',
        handler: () => commandPalette.open(),
        description: 'Ouvrir la palette de commandes',
        enabled: isAuthenticated,
      },
      {
        key: 'ctrl+,',
        handler: openSettings,
        description: 'Ouvrir les réglages',
        enabled: canOpenSettings,
      },
    ],
    [canOpenSettings, openSettings, isAuthenticated, commandPalette]
  )

  return (
    <header style={{ 
      padding: '0.4rem 1rem', 
      borderBottom: `1px solid ${theme.border.primary}`, 
      display: 'flex', 
      justifyContent: 'space-between', 
      alignItems: 'center',
      flexWrap: 'wrap',
      rowGap: '0.5rem',
      backgroundColor: theme.background.secondary,
      gap: '1rem',
      position: 'relative',
      minWidth: 0,
      width: '100%',
      boxSizing: 'border-box',
    }}>
      {/* Base `auto` + `wrap` : le bloc prend ce qu'il lui faut et passe a la ligne plutot que
          de chevaucher la recherche. */}
      <div
        style={{
          flex: '0 1 auto',
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
          rowGap: '0.35rem',
          flexWrap: 'wrap',
          minWidth: 0,
        }}
      >
        <h1
          style={{
            margin: 0,
            fontFamily: redesignFont.serif,
            fontSize: '19px',
            fontWeight: 400,
            whiteSpace: 'nowrap',
            letterSpacing: '-0.01em',
          }}
        >
          <Link
            to="/"
            data-testid="header-home-link"
            aria-label="Accueil DialogueGenerator"
            style={{
              color: theme.text.primary,
              textDecoration: 'none',
              cursor: 'pointer',
            }}
          >
            Dialogue
            <span style={{ color: redesignAccent.base, fontStyle: 'italic' }}>Generator</span>
          </Link>
        </h1>
        {user?.role === 'guest' && (
          <span
            data-testid="guest-mode-banner"
            role="status"
            style={{
              fontFamily: redesignFont.mono,
              fontSize: '10px',
              letterSpacing: '0.09em',
              textTransform: 'uppercase',
              color: redesignText.label,
              whiteSpace: 'nowrap',
            }}
          >
            Invité — lecture seule
          </span>
        )}
        {/* Horodatage de build : en info-bulle seulement, il n'a pas sa place dans le chrome. */}
        <span
          title={`Date de compilation : ${new Date(__BUILD_DATE__).toLocaleString('fr-FR')}`}
          aria-hidden
          style={{
            width: 4,
            height: 4,
            borderRadius: '50%',
            backgroundColor: redesignText.label,
            flexShrink: 0,
          }}
        />
      </div>
      
      {/* Recherche : alignée à droite avec Réglages / avatar (écran 1c). */}
      {isAuthenticated && (
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', flexShrink: 0 }}>
          {/* Écran 1c : la recherche est un libellé mono, pas un champ. */}
          <button
            type="button"
            onClick={() => commandPalette.open()}
            aria-label="Rechercher une action, un personnage, un lieu"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              minHeight: TOUCH_TARGET_MIN_PX,
              boxSizing: 'border-box',
              padding: '0 0.25rem',
              backgroundColor: 'transparent',
              border: 'none',
              cursor: 'pointer',
              fontFamily: redesignFont.mono,
              fontSize: '10.5px',
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: redesignText.label,
              whiteSpace: 'nowrap',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = theme.text.secondary
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = redesignText.label
            }}
          >
            <span aria-hidden>{formatShortcut('ctrl+k')}</span>
            <span>Rechercher</span>
          </button>
        </div>
      )}
      
      {/* Section droite : Reglages, Utilisateur. Base `auto`, sinon le contenu deborde par-dessus
          le titre en dessous de ~400 px. */}
      <div style={{ flex: '1 1 auto', display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '0.75rem', minWidth: 0, flexWrap: 'wrap' }}>
        <HelpLink
          data-testid="header-help-link"
          style={{ ...headerMonoLinkStyle, textDecoration: 'none' }}
          onMouseEnter={(e) => {
            e.currentTarget.style.color = theme.text.secondary
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.color = redesignText.label
          }}
        >
          Aide
        </HelpLink>
        {canOpenSettings && (
          <Link
            to={settingsHref()}
            data-testid="header-settings-link"
            aria-keyshortcuts="Control+,"
            style={{ ...headerMonoLinkStyle, textDecoration: 'none' }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = theme.text.secondary
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = redesignText.label
            }}
          >
            Réglages
          </Link>
        )}
        <AccountMenu />
      </div>
    </header>
  )
}

