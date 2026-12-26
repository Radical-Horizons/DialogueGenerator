import { redesignFont, redesignText } from '../../../../theme/redesignTokens'
import { ErrorLine, NoticeLine } from './ErrorLine'
import { HomeBackupAlert } from './HomeBackupAlert'
import { secondaryText } from './homeStyles'
import { NewSceneButton, SCENE_HOME_READ_ONLY } from './NewSceneButton'

export const SCENE_HOME_EMPTY_TEXT =
  "Une scène réunit un PNJ, un PJ et ce qui doit se passer ; le dialogue s'écrit ensuite, à la main ou avec le modèle."

/** Accueil sans aucune scène (board `Etats` 06) : il dit ce qu'est une scène et ne propose qu'un geste. */
export function EmptySceneHome({
  notice,
  onCreateScene,
  creating,
  createError,
  compact,
}: {
  notice?: string | null
  onCreateScene?: () => void
  creating: boolean
  createError: string | null
  compact: boolean
}) {
  return (
    <section
      data-testid="scene-home"
      aria-label="Accueil"
      style={{
        flex: 1,
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        padding: compact ? '20px 14px' : '20px 34px',
      }}
    >
      {notice && <NoticeLine message={notice} />}
      <HomeBackupAlert compact={compact} />
      <h1
        style={{
          margin: '0 0 9px',
          fontFamily: redesignFont.serif,
          fontWeight: 400,
          fontSize: '26px',
          lineHeight: 1.15,
          color: redesignText.strong,
        }}
      >
        Aucune scène pour l'instant.
      </h1>
      <p style={{ ...secondaryText, margin: '0 0 20px', maxWidth: 320 }}>{SCENE_HOME_EMPTY_TEXT}</p>
      {onCreateScene ? (
        <NewSceneButton onClick={onCreateScene} creating={creating} />
      ) : (
        <p style={secondaryText}>{SCENE_HOME_READ_ONLY}</p>
      )}
      {createError && (
        <div style={{ marginTop: 9 }}>
          <ErrorLine message={createError} />
        </div>
      )}
    </section>
  )
}
