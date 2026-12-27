/** Adresse réservée aux comptes, ouverte par un invité : une phrase et « Connexion », aucun appel au serveur. */
import { Link } from 'react-router-dom'
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import {
  redesignAccent,
  redesignFont,
  redesignRadius,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import { SCENE_HOME_HREF } from '../scene/shell/legacyRoutes'
import { LoginLink } from './LoginLink'

export function AccountRequiredPage() {
  return (
    <main
      data-testid="account-required"
      style={{
        minHeight: '100dvh',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        justifyContent: 'center',
        gap: 20,
        padding: '20px clamp(14px, 8vw, 120px)',
        background: redesignSurface.base,
        color: redesignText.body,
        fontFamily: redesignFont.sans,
      }}
    >
      <Link
        to={SCENE_HOME_HREF}
        aria-label="Toutes les scènes"
        style={{ fontFamily: redesignFont.serif, fontSize: '19px', color: redesignText.strong, textDecoration: 'none' }}
      >
        Dialogue<span style={{ fontStyle: 'italic', color: redesignAccent.base }}>Generator</span>
      </Link>
      <h1
        style={{
          margin: 0,
          fontFamily: redesignFont.serif,
          fontWeight: 400,
          fontSize: '26px',
          lineHeight: 1.15,
          color: redesignText.strong,
        }}
      >
        Cet écran demande un compte.
      </h1>
      <LoginLink
        className="dg-btn-primary"
        style={{
          minHeight: TOUCH_TARGET_MIN_PX,
          boxSizing: 'border-box',
          display: 'inline-flex',
          alignItems: 'center',
          padding: '0 20px',
          borderRadius: redesignRadius.control,
          fontSize: '13px',
        }}
      />
    </main>
  )
}
