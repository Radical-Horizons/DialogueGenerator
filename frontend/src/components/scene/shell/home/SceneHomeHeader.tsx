import type { ReactNode } from 'react'
import { redesignFont, redesignText } from '../../../../theme/redesignTokens'
import { ErrorLine, NoticeLine } from './ErrorLine'
import { HomeBackupAlert } from './HomeBackupAlert'
import { homeGutter, secondaryText } from './homeStyles'
import { NewSceneButton, SCENE_HOME_READ_ONLY } from './NewSceneButton'

/** Titre, totaux de toute la liste et bouton « Nouvelle scène », puis ce qu'il faut dire d'abord. */
export function SceneHomeHeader({
  summary,
  tools,
  notice,
  onCreateScene,
  creating,
  createError,
  compact,
}: {
  /** `null` tant que la liste n'est pas lue. */
  summary: string | null
  /** À gauche de « Nouvelle scène » : affichage et exports. */
  tools: ReactNode
  notice?: string | null
  onCreateScene?: () => void
  creating: boolean
  createError: string | null
  compact: boolean
}) {
  return (
    <div
      style={{
        flex: 'none',
        padding: `26px ${homeGutter(compact)}px 20px`,
        display: 'flex',
        flexDirection: 'column',
        gap: 20,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 20,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 20, rowGap: 9, minWidth: 0 }}>
          <h1
            style={{
              margin: 0,
              fontFamily: redesignFont.serif,
              fontWeight: 400,
              fontSize: '34px',
              lineHeight: 1,
              color: redesignText.strong,
            }}
          >
            Scènes
          </h1>
          {summary && (
            <span
              data-testid="scene-home-summary"
              style={{
                fontFamily: redesignFont.mono,
                fontSize: '10px',
                letterSpacing: '0.08em',
                color: redesignText.label,
                whiteSpace: 'nowrap',
              }}
            >
              {summary}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 20 }}>
          {tools}
          {onCreateScene ? (
            <NewSceneButton onClick={onCreateScene} creating={creating} />
          ) : (
            <p style={{ ...secondaryText, fontSize: '12.5px' }}>{SCENE_HOME_READ_ONLY}</p>
          )}
        </div>
      </div>
      {createError && <ErrorLine message={createError} />}
      {notice && <NoticeLine message={notice} />}
      <HomeBackupAlert compact={compact} />
    </div>
  )
}
