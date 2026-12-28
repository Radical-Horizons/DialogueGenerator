/**
 * Bandeau de lecture seule de la scène (board `Etats` 01, story 20.10) : monté une fois par
 * `SceneShell` au-dessus des vues Script et Graphe. Un invité lit « LECTURE SEULE · MODE INVITÉ —
 * Se connecter pour écrire » ; un document seulement non modifiable, « LECTURE SEULE ».
 * Scène d'exemple (story 11.4, board `Exemple`) : « LECTURE SEULE · SCÈNE D'EXEMPLE » et le geste qui
 * permet d'écrire, copier pour un compte, se connecter pour l'invité.
 */
import { COPYING_SCENE, useCopyScene } from '../../../hooks/useCopyScene'
import { useScenePhone, useSceneTargetHeight } from '../../../hooks/useSceneBinderLayout'
import { useGraphStore } from '../../../store/graphStore'
import { useAuthStore } from '../../../store/authStore'
import { useSceneReadOnly } from '../../../hooks/useSceneReadOnly'
import { isSampleScene, SAMPLE_SCENE_ID } from '../../../utils/sampleScene'
import { LoginLink } from '../../auth/LoginLink'
import { redesignAccent, redesignHairline, redesignText } from '../../../theme/redesignTokens'
import { buttonStyle } from '../sceneStyles'
import { LockIcon } from '../script/LockIcon'
import { monoText } from '../script/scriptModel'

function noteLabel(sample: boolean, isGuest: boolean): string {
  if (sample) return "LECTURE SEULE · SCÈNE D'EXEMPLE"
  return isGuest ? 'LECTURE SEULE · MODE INVITÉ' : 'LECTURE SEULE'
}

function CopySample() {
  const { copying, copyScene } = useCopyScene()
  const minHeight = useSceneTargetHeight(24)
  const phone = useScenePhone()
  return (
    <>
      {!phone && (
        <>
          <span aria-hidden="true" style={{ color: redesignText.label }}>
            —
          </span>
          <span style={{ fontSize: '12.5px', color: redesignText.secondary }}>Pour la modifier :</span>
        </>
      )}
      <button
        type="button"
        data-testid="scene-read-only-copy"
        disabled={copying}
        aria-busy={copying || undefined}
        onClick={() => void copyScene(SAMPLE_SCENE_ID)}
        style={{ ...buttonStyle, minHeight, flex: 'none', marginLeft: phone ? 'auto' : undefined, color: redesignText.body }}
      >
        {copying ? COPYING_SCENE : 'Copier la scène'}
      </button>
    </>
  )
}

export function SceneReadOnlyNote() {
  const sample = useGraphStore((s) => isSampleScene(s.documentId))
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
        flexWrap: sample && !isGuest ? 'nowrap' : 'wrap',
        gap: '0 9px',
        padding: '5px 18px',
        borderBottom: `1px solid ${redesignHairline.standard}`,
      }}
    >
      <LockIcon color={redesignText.secondary} />
      {/* Exemple au téléphone : le libellé prend deux lignes et laisse « Copier la scène » à sa droite. */}
      <span style={{ ...monoText(10, '0.1em'), lineHeight: 1.5, color: redesignText.secondary, ...(sample && !isGuest ? { flex: '0 1 auto', minWidth: 0 } : {}) }}>
        {noteLabel(sample, isGuest)}
      </span>
      {sample && !isGuest && <CopySample />}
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
