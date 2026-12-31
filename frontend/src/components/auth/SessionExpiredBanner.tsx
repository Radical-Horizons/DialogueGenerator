/**
 * « Session expirée · Se reconnecter » : la connexion ramène à l'adresse quittée. Pas de fermeture :
 * rien ne s'enregistre plus tant que le compte n'est pas reconnecté.
 */
import { useLocation } from 'react-router-dom'
import { useSessionExpiredStore } from '../../store/sessionExpiredStore'
import { redesignAccent } from '../../theme/redesignTokens'
import { noticeBannerStyle, noticeButtonStyle } from '../shared/noticeBanner'
import { LoginLink } from './LoginLink'
import { LOGIN_PATH } from './loginReturn'

export function SessionExpiredBanner() {
  const expired = useSessionExpiredStore((state) => state.expired)
  const { pathname } = useLocation()
  if (!expired || pathname === LOGIN_PATH) return null
  return (
    <div role="alert" data-testid="session-expired-banner" style={noticeBannerStyle}>
      <span>Session expirée : plus rien ne s'enregistre</span>
      <LoginLink
        style={{ ...noticeButtonStyle, display: 'inline-flex', alignItems: 'center', color: redesignAccent.text, fontWeight: 500 }}
      >
        Se reconnecter
      </LoginLink>
    </div>
  )
}
