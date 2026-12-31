/**
 * Réglages › Compte (story 20.27) : identifiant, « Changer mon mot de passe », Déconnexion, lien
 * Administration pour l'admin actif, version de l'app.
 */
import { useState } from 'react'
import { Link } from 'react-router-dom'
import * as authAPI from '../../api/auth'
import { selectIsActiveAdmin } from '../../store/authSelectors'
import { useAuthStore } from '../../store/authStore'
import { failureMessage } from '../../types/errors'
import { toastManager } from '../../store/toastStore'
import { ChangePasswordModal } from '../auth/ChangePasswordModal'
import { redesignFont, redesignText } from '../../theme/redesignTokens'
import { SettingsBlock } from './SettingsBlock'
import { settingsOutlineButton } from './settingsStyles'

export function SettingsAccountSection() {
  const user = useAuthStore((s) => s.user)
  const logout = useAuthStore((s) => s.logout)
  const [passwordOpen, setPasswordOpen] = useState(false)
  const [closingAll, setClosingAll] = useState(false)
  if (!user) return null

  const logoutEverywhere = async () => {
    setClosingAll(true)
    try {
      await authAPI.logoutEverywhere()
    } catch (error) {
      setClosingAll(false)
      toastManager.show(failureMessage('Déconnexion impossible, les sessions restent ouvertes', error), 'error')
      return
    }
    await logout()
  }

  const isAdmin = selectIsActiveAdmin({ user })

  return (
    <>
      <SettingsBlock id="identity" title="IDENTIFIANT">
        <p style={{ margin: 0, display: 'flex', alignItems: 'baseline', gap: 14, flexWrap: 'wrap' }}>
          <span data-testid="settings-username" style={{ fontSize: '14px', fontWeight: 500, color: redesignText.strong }}>
            {user.username}
          </span>
          <span style={{ fontFamily: redesignFont.mono, fontSize: '10px', letterSpacing: '0.06em', color: redesignText.muted }}>
            {user.role.toUpperCase()}
          </span>
        </p>
      </SettingsBlock>
      <SettingsBlock id="password" title="MOT DE PASSE">
        <button type="button" onClick={() => setPasswordOpen(true)} style={settingsOutlineButton}>
          Changer mon mot de passe
        </button>
      </SettingsBlock>
      {isAdmin && (
        <SettingsBlock id="admin" title="ADMINISTRATION" hint="Utilisateurs, modèles et journal d'audit.">
          <Link
            to="/admin"
            style={{ ...settingsOutlineButton, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}
          >
            Administration
          </Link>
        </SettingsBlock>
      )}
      <SettingsBlock id="logout" title="SESSION">
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => void logout()} style={settingsOutlineButton}>
            Déconnexion
          </button>
          <button
            type="button"
            disabled={closingAll}
            onClick={() => void logoutEverywhere()}
            style={settingsOutlineButton}
          >
            Se déconnecter de tous les appareils
          </button>
        </div>
      </SettingsBlock>
      <SettingsBlock id="version" title="VERSION">
        <p style={{ margin: 0, fontFamily: redesignFont.mono, fontSize: '12px', color: redesignText.secondary }}>
          {__APP_VERSION__} · COMPILÉE LE {new Date(__BUILD_DATE__).toLocaleString('fr-FR')}
        </p>
      </SettingsBlock>
      <ChangePasswordModal isOpen={passwordOpen} onClose={() => setPasswordOpen(false)} />
    </>
  )
}
