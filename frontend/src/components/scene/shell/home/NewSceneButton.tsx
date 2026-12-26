import { theme } from '../../../../theme'
import { redesignAccent, redesignFont } from '../../../../theme/redesignTokens'

/** À la place du bouton, pour l'invité. */
export const SCENE_HOME_READ_ONLY = 'Lecture seule : la création de scènes demande un compte.'

export function NewSceneButton({ onClick, creating }: { onClick: () => void; creating: boolean }) {
  return (
    <button
      type="button"
      data-testid="scene-home-new"
      onClick={onClick}
      disabled={creating}
      aria-busy={creating || undefined}
      aria-keyshortcuts="Alt+N"
      style={{
        height: 34,
        flex: 'none',
        alignSelf: 'flex-start',
        display: 'flex',
        alignItems: 'center',
        gap: 9,
        padding: '0 14px',
        border: 'none',
        borderRadius: 6,
        background: redesignAccent.fill,
        color: theme.button.primary.color,
        fontFamily: 'inherit',
        fontSize: '13px',
        fontWeight: 600,
        cursor: creating ? 'progress' : 'pointer',
        opacity: creating ? 0.7 : 1,
      }}
    >
      Nouvelle scène
      <span style={{ fontFamily: redesignFont.mono, fontSize: '10px', fontWeight: 400, letterSpacing: '0.05em' }}>
        ALT+N
      </span>
    </button>
  )
}
