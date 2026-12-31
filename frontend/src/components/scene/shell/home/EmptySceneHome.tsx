import type { ReactNode } from 'react'
import { redesignFont, redesignText } from '../../../../theme/redesignTokens'
import { LoginLink } from '../../../auth/LoginLink'
import { ErrorLine, NoticeLine } from './ErrorLine'
import { HomeBackupAlert } from './HomeBackupAlert'
import { secondaryText } from './homeStyles'
import { NewSceneButton } from './NewSceneButton'

export const SCENE_HOME_EMPTY_TEXT =
  "Une scène réunit un PNJ, un PJ et ce qui doit se passer ; le dialogue s'écrit ensuite, à la main ou avec le modèle."
export const SCENE_HOME_GUEST_EMPTY_TEXT = "L'équipe n'a ouvert aucune scène aux invités."

/** Accueil sans aucune scène (board `Etats` 06) : ce qu'est une scène et un seul geste ; pour l'invité, « Connexion ». */
export function EmptySceneHome({
  notice,
  onCreateScene,
  creating,
  createError,
  compact,
  children,
}: {
  notice?: string | null
  /** Absent pour l'invité. */
  onCreateScene?: () => void
  creating: boolean
  createError: string | null
  compact: boolean
  /** Groupe EXEMPLE, sous le geste ; absent : l'écran est centré. */
  children?: ReactNode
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
        ...(children
          ? { minHeight: 0, overflowY: 'auto', padding: compact ? '34px 14px 20px' : '80px 40px 20px' }
          : { justifyContent: 'center', padding: compact ? '20px 14px' : '20px 34px' }),
      }}
    >
      {notice && <NoticeLine message={notice} />}
      <HomeBackupAlert compact={compact} style={{ marginBottom: 20 }} />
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
      <p style={{ ...secondaryText, margin: '0 0 20px', maxWidth: 320 }}>
        {onCreateScene ? SCENE_HOME_EMPTY_TEXT : SCENE_HOME_GUEST_EMPTY_TEXT}
      </p>
      {onCreateScene ? (
        <NewSceneButton onClick={onCreateScene} creating={creating} />
      ) : (
        <LoginLink
          className="dg-btn-primary"
          style={{ alignSelf: 'flex-start', padding: '9px 14px', borderRadius: 6, fontSize: '13px' }}
        />
      )}
      {createError && (
        <div style={{ marginTop: 9 }}>
          <ErrorLine message={createError} />
        </div>
      )}
      {children && <div style={{ flex: 'none', marginTop: 34 }}>{children}</div>}
    </section>
  )
}
