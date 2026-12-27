/**
 * Bandeau de lecture seule de la scène (board `Etats` 01, story 20.10) : monté une fois par
 * `SceneShell` au-dessus des vues Script et Graphe. Un invité lit « LECTURE SEULE · MODE INVITÉ —
 * Se connecter pour écrire » ; un document seulement non modifiable, « LECTURE SEULE ».
 */
import { useAuthStore } from '../../../store/authStore'
import { useSceneReadOnly } from '../../../hooks/useSceneReadOnly'
import { LoginLink } from '../../auth/LoginLink'
import { redesignAccent, redesignHairline, redesignText } from '../../../theme/redesignTokens'
import { LockIcon } from '../script/LockIcon'
import { monoText } from '../script/scriptModel'

export function SceneReadOnlyNote() {
  const readOnly = useSceneReadOnly()
  const isGuest = useAuthStore((s) => s.user?.role === 'guest' || !s.isAuthenticated)
  if (!readOnly) return null
  return (
    <div
      role="note"
      data-testid="scene-read-only-note"
      style={{
        // Au téléphone, le bandeau de l'invité passe à la ligne.
        minHeight: 30,
        flex: 'none',
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '0 9px',
        padding: '5px 18px',
        borderBottom: `1px solid ${redesignHairline.standard}`,
      }}
    >
      <LockIcon color={redesignText.secondary} />
      <span style={{ ...monoText(10, '0.1em'), color: redesignText.secondary }}>
        {isGuest ? 'LECTURE SEULE · MODE INVITÉ' : 'LECTURE SEULE'}
      </span>
      {isGuest && (
        <>
          <span aria-hidden="true" style={{ color: redesignText.label }}>
            —
          </span>
          <LoginLink style={{ fontSize: '12.5px', color: redesignAccent.text }}>Se connecter pour écrire</LoginLink>
        </>
      )}
    </div>
  )
}
