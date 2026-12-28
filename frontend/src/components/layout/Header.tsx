/**
 * Composant Header avec authentification et barre de recherche.
 */
import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { selectIsGuest } from '../../store/authSelectors'
import { useAuthStore } from '../../store/authStore'
import { useCommandPaletteStore } from '../../store/commandPaletteStore'
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts'
import { settingsHref } from '../../utils/settingsModel'
import { HelpLink } from '../help/HelpLink'
import { useOpenSettings } from '../../hooks/useOpenSettings'
import { AccountMenu } from './AccountMenu'
import { theme } from '../../theme'
import { redesignAccent, redesignFont, redesignText } from '../../theme/redesignTokens'
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import { visuallyHidden } from '../../theme/visuallyHidden'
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
  border: 'none',
  cursor: 'pointer',
  fontFamily: redesignFont.mono,
  fontSize: '10.5px',
  letterSpacing: '0.08em',
  textTransform: 'uppercase',
  whiteSpace: 'nowrap',
}

export function Header() {
  const { user, isAuthenticated } = useAuthStore()
  const openPalette = useCommandPaletteStore((s) => s.open)
  const { openSettings } = useOpenSettings()
  // `/login` garde cet en-tête pour l'invité, à qui les Réglages sont fermés.
  const canOpenSettings = !selectIsGuest({ user, isAuthenticated })
  useKeyboardShortcuts(
    [
      {
        key: 'ctrl+k',
        handler: openPalette,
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
    [canOpenSettings, openSettings, isAuthenticated]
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
        <div
          style={{
            lineHeight: 1.1,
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
        </div>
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
            onClick={openPalette}
            className="dg-label-btn"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              minHeight: TOUCH_TARGET_MIN_PX,
              boxSizing: 'border-box',
              padding: '0 0.25rem',
              border: 'none',
              cursor: 'pointer',
              fontFamily: redesignFont.mono,
              fontSize: '10.5px',
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              whiteSpace: 'nowrap',
            }}
          >
            <span aria-hidden>{formatShortcut('ctrl+k')}</span>
            <span>
              Rechercher
              {/* Fait partie du nom lu : un `aria-label` ne contiendrait pas le libellé affiché, raccourci compris. */}
              <span style={visuallyHidden}> une action, un personnage, un lieu</span>
            </span>
          </button>
        </div>
      )}
      
      {/* Section droite : Reglages, Utilisateur. Base `auto`, sinon le contenu deborde par-dessus
          le titre en dessous de ~400 px. */}
      <div style={{ flex: '1 1 auto', display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '0.75rem', minWidth: 0, flexWrap: 'wrap' }}>
        <HelpLink
          data-testid="header-help-link"
          className="dg-label-btn"
          style={{ ...headerMonoLinkStyle, textDecoration: 'none' }}
        >
          Aide
        </HelpLink>
        {canOpenSettings && (
          <Link
            to={settingsHref()}
            data-testid="header-settings-link"
            aria-keyshortcuts="Control+,"
            className="dg-label-btn"
            style={{ ...headerMonoLinkStyle, textDecoration: 'none' }}
          >
            Réglages
          </Link>
        )}
        <AccountMenu />
      </div>
    </header>
  )
}

