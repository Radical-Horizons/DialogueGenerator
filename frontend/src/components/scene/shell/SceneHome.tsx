/**
 * Accueil provisoire de `/scene` sans scène (story 20.5, lot C) : boards `Bibliotheque`
 * (en-tête, liste) et `Etats` 06 (vide), réduits à la liste et « Nouvelle scène ».
 * Filtres, couvertures, « REPRENDRE » et compteurs d'état : story 20.26.
 */
import type { CSSProperties } from 'react'
import type { UnityDialogueMetadata } from '../../../types/api'
import { getDialogueDisplayTitle } from '../../../utils/formatDialogueTitle'
import {
  redesignAccent,
  redesignFont,
  redesignHairline,
  redesignText,
} from '../../../theme/redesignTokens'
import { formatSceneModified, sceneReplyLabel, sortScenesForBinder } from './sceneRoute'

export const SCENE_HOME_EMPTY_TITLE = "Aucune scène pour l'instant."
export const SCENE_HOME_EMPTY_TEXT =
  "Une scène réunit un PNJ, un PJ et ce qui doit se passer ; le dialogue s'écrit ensuite, à la main ou avec le modèle."
export const SCENE_HOME_READ_ONLY = 'Lecture seule : la création de scènes demande un compte.'

export interface SceneHomeProps {
  scenes: UnityDialogueMetadata[] | null
  isLoading: boolean
  loadError: boolean
  /** Absent pour l'invité : ni bouton, ni création. */
  onCreateScene?: () => void
  creating: boolean
  createError: string | null
  onOpenScene: (scene: UnityDialogueMetadata) => void
  /** Avis en tête (scène demandée introuvable). */
  notice?: string | null
}

const monoMeta: CSSProperties = {
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.05em',
  lineHeight: 1.6,
  color: redesignText.muted,
}

const secondaryText: CSSProperties = {
  margin: 0,
  fontSize: '13.5px',
  lineHeight: 1.55,
  color: redesignText.secondary,
}

function NewSceneButton({ onClick, creating }: { onClick: () => void; creating: boolean }) {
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
        color: '#ffffff',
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

function ErrorLine({ message }: { message: string }) {
  return (
    <p role="alert" data-testid="scene-home-error" style={{ ...secondaryText, fontSize: '12.5px' }}>
      {message}
    </p>
  )
}

export function SceneHome({
  scenes,
  isLoading,
  loadError,
  onCreateScene,
  creating,
  createError,
  onOpenScene,
  notice,
}: SceneHomeProps) {
  const noticeLine = notice ? (
    <p role="alert" style={{ ...secondaryText, fontSize: '13px' }}>
      {notice}
    </p>
  ) : null

  // Board `Etats` 06 : le premier écran dit ce qu'est une scène et ne propose qu'un geste.
  if (scenes && scenes.length === 0) {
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
          padding: '20px 34px',
        }}
      >
        {noticeLine}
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
          {SCENE_HOME_EMPTY_TITLE}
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

  const sorted = scenes ? sortScenesForBinder(scenes) : []
  const totalReplies = sorted.reduce((sum, s) => sum + (typeof s.reply_count === 'number' ? s.reply_count : 0), 0)
  const summary = scenes
    ? `${scenes.length} ${scenes.length <= 1 ? 'SCÈNE' : 'SCÈNES'} · ${totalReplies} ${totalReplies <= 1 ? 'RÉPLIQUE' : 'RÉPLIQUES'}`
    : null

  return (
    <section
      data-testid="scene-home"
      aria-label="Accueil"
      style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column' }}
    >
      <div style={{ flex: 'none', padding: '26px 40px 20px', display: 'flex', flexDirection: 'column', gap: 9 }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 20 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 20, minWidth: 0 }}>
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
          {onCreateScene ? (
            <NewSceneButton onClick={onCreateScene} creating={creating} />
          ) : (
            <p style={{ ...secondaryText, fontSize: '12.5px' }}>{SCENE_HOME_READ_ONLY}</p>
          )}
        </div>
        {createError && <ErrorLine message={createError} />}
        {noticeLine}
      </div>

      <div
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          padding: '0 40px',
          borderTop: `1px solid ${redesignHairline.standard}`,
        }}
      >
        {isLoading && !scenes && <p style={{ ...secondaryText, padding: '20px 0' }}>Chargement des scènes…</p>}
        {loadError && !scenes && (
          <p role="alert" style={{ ...secondaryText, padding: '20px 0' }}>
            Les scènes n'ont pas pu être lues.
          </p>
        )}
        {sorted.length > 0 && (
          <ol aria-label="Toutes les scènes" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {sorted.map((scene) => {
              const meta = [sceneReplyLabel(scene), formatSceneModified(scene.modified_time)].filter(
                (part): part is string => Boolean(part),
              )
              return (
                <li key={scene.filename} style={{ borderBottom: `1px solid ${redesignHairline.standard}` }}>
                  <button
                    type="button"
                    data-testid="scene-home-item"
                    onClick={() => onOpenScene(scene)}
                    style={{
                      width: 'calc(100% + 28px)',
                      margin: '0 -14px',
                      boxSizing: 'border-box',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'stretch',
                      gap: 9,
                      padding: '20px 14px',
                      border: 'none',
                      borderRadius: 6,
                      background: 'transparent',
                      textAlign: 'left',
                      fontFamily: 'inherit',
                      color: 'inherit',
                      cursor: 'pointer',
                    }}
                  >
                    <span
                      style={{
                        fontFamily: redesignFont.serif,
                        fontSize: '20px',
                        lineHeight: 1.2,
                        color: redesignText.strong,
                      }}
                    >
                      {getDialogueDisplayTitle(scene)}
                    </span>
                    {meta.length > 0 && <span style={monoMeta}>{meta.join(' · ')}</span>}
                  </button>
                </li>
              )
            })}
          </ol>
        )}
      </div>
    </section>
  )
}
