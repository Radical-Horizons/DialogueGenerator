/**
 * Formulaire de connexion.
 */
import { useState, useEffect, type CSSProperties, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuthStore } from '../../store/authStore'
import { useSessionExpiredStore } from '../../store/sessionExpiredStore'
import { getErrorMessage } from '../../types/errors'
import { theme } from '../../theme'
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import { redesignControl, redesignRadius, redesignState, redesignText } from '../../theme/redesignTokens'
import { PasswordInput } from '../shared/PasswordInput'
import { SCENE_HOME_HREF } from '../scene/shell/legacyRoutes'
import { useLoginDestination } from './loginReturn'

const labelStyle: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 5, margin: 0, fontSize: '13px', color: redesignText.secondary }

const fieldStyle: CSSProperties = {
  width: '100%',
  minHeight: TOUCH_TARGET_MIN_PX,
  boxSizing: 'border-box',
  padding: '9px 14px',
  backgroundColor: theme.input.background,
  border: `1px solid ${theme.input.border}`,
  borderRadius: redesignRadius.control,
  color: theme.input.color,
  // Sous 16 px, un téléphone zoome sur le champ.
  fontSize: '16px',
}

const buttonStyle: CSSProperties = {
  width: '100%',
  minHeight: TOUCH_TARGET_MIN_PX,
  padding: '0 20px',
  borderRadius: redesignRadius.control,
  fontFamily: 'inherit',
  fontSize: '14px',
}

/** @param children Titre de l'écran. */
export function LoginForm({ children }: { children?: ReactNode }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const {
    login,
    loginAsGuest,
    isLoading,
    isAuthenticated,
    user,
    bootError,
    clearBootError,
    initialize,
  } = useAuthStore()
  const sessionExpired = useSessionExpiredStore((state) => state.expired)
  const navigate = useNavigate()
  const destination = useLoginDestination()

  // /login est hors ProtectedRoute : garantir le boot guest / clear isLoading
  useEffect(() => {
    void initialize().catch((err) => {
      console.error('[LoginForm] Erreur initialisation auth:', err)
    })
  }, [initialize])

  // Rediriger seulement si compte writer/admin (guest doit pouvoir ouvrir /login), et session en cours :
  // expirée, le compte est encore en mémoire et la connexion renverrait à la scène sans rien demander.
  useEffect(() => {
    if (isAuthenticated && user && user.role !== 'guest' && !sessionExpired) {
      navigate(destination, { replace: true })
    }
  }, [isAuthenticated, user, sessionExpired, navigate, destination])

  useEffect(() => {
    return () => {
      clearBootError()
    }
  }, [clearBootError])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    try {
      await login(username, password)
      navigate(destination, { replace: true })
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  const handleGuest = async () => {
    setError(null)
    try {
      await loginAsGuest()
      navigate(SCENE_HOME_HREF, { replace: true })
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  const failure = error || bootError
  return (
    <form
      onSubmit={handleSubmit}
      style={{ width: '100%', maxWidth: 400, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}
    >
      {children}
      {failure && (
        <div role="alert" style={{ color: redesignState.error, fontSize: '13px', lineHeight: 1.5 }}>
          {failure}
        </div>
      )}
      <label htmlFor="username" style={labelStyle}>
        Nom d'utilisateur
        <input
          id="username"
          name="username"
          type="text"
          autoComplete="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          required
          style={fieldStyle}
        />
      </label>
      <label htmlFor="password" style={labelStyle}>
        Mot de passe
        <PasswordInput
          id="password"
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          style={fieldStyle}
        />
      </label>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
        <button type="submit" disabled={isLoading} className="dg-btn-primary" style={buttonStyle}>
          {isLoading ? 'Connexion…' : 'Se connecter'}
        </button>
        <button
          type="button"
          data-testid="continue-as-guest"
          disabled={isLoading}
          onClick={() => void handleGuest()}
          style={{
            ...buttonStyle,
            background: 'transparent',
            color: redesignText.row,
            border: `1px solid ${redesignControl.border}`,
            cursor: isLoading ? 'wait' : 'pointer',
          }}
        >
          Continuer en invité
        </button>
        <p style={{ margin: 0, fontSize: '12.5px', lineHeight: 1.5, color: redesignText.secondary }}>
          Un invité lit les scènes ouvertes à tous, sans compte.
        </p>
      </div>
    </form>
  )
}
