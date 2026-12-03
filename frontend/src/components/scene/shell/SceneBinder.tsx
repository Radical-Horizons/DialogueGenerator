/**
 * Classeur 252 px d'une scène ouverte (boards `Main` et `Graphe`) : une ligne par
 * dialogue, la plus récente en haut ; liens « Usage et coûts » et « Réglages ».
 * « + » (lot C) crée une scène ; Fiches du GDD et Profils d'auteur arrivent avec 20.25 et 20.27.
 */
import { Link } from 'react-router-dom'
import type { CSSProperties } from 'react'
import type { UnityDialogueMetadata } from '../../../types/api'
import { getDialogueDisplayTitle } from '../../../utils/formatDialogueTitle'
import { isSameScene, sceneReplyLabel, sortScenesForBinder } from './sceneRoute'
import {
  redesignAccent,
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignText,
} from '../../../theme/redesignTokens'

export interface SceneBinderProps {
  scenes: UnityDialogueMetadata[] | null
  isLoading: boolean
  loadError: boolean
  currentSceneId: string | null
  onOpenScene: (scene: UnityDialogueMetadata) => void
  /** Absent pour l'invité : les réglages sont en écriture. */
  onOpenSettings?: () => void
  /** Absent pour l'invité : pas de « + ». */
  onCreateScene?: () => void
  creating?: boolean
  createError?: string | null
}

export const SCENE_BINDER_EMPTY_TEXT = "Les scènes s'afficheront ici, la plus récente en haut."

const monoLabel: CSSProperties = {
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.12em',
  color: redesignText.label,
}

const footerLinkStyle: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: '7px 20px',
  fontSize: '13px',
  color: redesignText.secondary,
  textDecoration: 'none',
  border: 'none',
  background: 'transparent',
  fontFamily: 'inherit',
  textAlign: 'left',
  cursor: 'pointer',
  width: '100%',
  boxSizing: 'border-box',
}

export function SceneBinder({
  scenes,
  isLoading,
  loadError,
  currentSceneId,
  onOpenScene,
  onOpenSettings,
  onCreateScene,
  creating = false,
  createError = null,
}: SceneBinderProps) {
  const sorted = scenes ? sortScenesForBinder(scenes) : []
  const countLabel = scenes
    ? `CLASSEUR — ${scenes.length} ${scenes.length <= 1 ? 'SCÈNE' : 'SCÈNES'}`
    : 'CLASSEUR'

  return (
    <aside
      aria-label="Classeur"
      style={{
        width: 252,
        flex: 'none',
        boxSizing: 'border-box',
        borderRight: `1px solid ${redesignHairline.standard}`,
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          minHeight: 28,
          padding: '14px 14px 9px 20px',
        }}
      >
        <span data-testid="scene-binder-count" style={monoLabel}>
          {countLabel}
        </span>
        {onCreateScene && (
          <button
            type="button"
            aria-label="Nouvelle scène"
            aria-keyshortcuts="Alt+N"
            title="Nouvelle scène · ALT+N"
            data-testid="scene-binder-new"
            onClick={onCreateScene}
            disabled={creating}
            aria-busy={creating || undefined}
            style={{
              width: 28,
              height: 28,
              flex: 'none',
              borderRadius: 6,
              border: `1px solid ${redesignControl.border}`,
              background: 'transparent',
              color: redesignText.body,
              fontSize: '15px',
              lineHeight: 1,
              cursor: creating ? 'progress' : 'pointer',
              padding: 0,
            }}
          >
            +
          </button>
        )}
      </div>
      {createError && (
        <p
          role="alert"
          data-testid="scene-binder-error"
          style={{ margin: 0, padding: '0 20px 9px', fontSize: '12.5px', lineHeight: 1.5, color: redesignText.secondary }}
        >
          {createError}
        </p>
      )}
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
        {isLoading && !scenes && (
          <p style={{ margin: 0, padding: '9px 20px', fontSize: '12.5px', color: redesignText.secondary }}>
            Chargement des scènes…
          </p>
        )}
        {loadError && !scenes && (
          <p role="alert" style={{ margin: 0, padding: '9px 20px', fontSize: '12.5px', color: redesignText.secondary }}>
            Les scènes n'ont pas pu être lues.
          </p>
        )}
        {scenes && scenes.length === 0 && (
          <p style={{ margin: 0, padding: '5px 20px 0', fontSize: '12.5px', lineHeight: 1.5, color: redesignText.secondary }}>
            {SCENE_BINDER_EMPTY_TEXT}
          </p>
        )}
        {sorted.length > 0 && (
          <ul aria-label="Scènes" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {sorted.map((scene, index) => {
              const current = isSameScene(scene.filename, currentSceneId)
              const replies = sceneReplyLabel(scene)
              return (
                <li key={scene.filename}>
                  <button
                    type="button"
                    data-testid="scene-binder-item"
                    aria-current={current ? 'page' : undefined}
                    onClick={() => onOpenScene(scene)}
                    style={{
                      width: '100%',
                      boxSizing: 'border-box',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'stretch',
                      gap: 3,
                      padding: '9px 20px',
                      border: 'none',
                      borderTop: index > 0 ? `1px solid ${redesignHairline.standard}` : 'none',
                      borderBottom:
                        index === sorted.length - 1 ? `1px solid ${redesignHairline.standard}` : 'none',
                      background: current ? redesignAccent.selectedBg : 'transparent',
                      boxShadow: current ? `inset 2px 0 0 ${redesignAccent.base}` : 'none',
                      textAlign: 'left',
                      fontFamily: 'inherit',
                      cursor: 'pointer',
                    }}
                  >
                    <span
                      style={{
                        fontSize: '13.5px',
                        fontWeight: current ? 500 : 400,
                        color: current ? redesignText.strong : redesignText.row,
                      }}
                    >
                      {getDialogueDisplayTitle(scene)}
                    </span>
                    {replies && (
                      <span
                        style={{
                          fontFamily: redesignFont.mono,
                          fontSize: '10px',
                          letterSpacing: '0.04em',
                          color: redesignText.muted,
                        }}
                      >
                        {replies}
                      </span>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
      <nav
        aria-label="Autour des scènes"
        style={{
          display: 'flex',
          flexDirection: 'column',
          padding: '9px 0 14px',
          borderTop: `1px solid ${redesignHairline.standard}`,
        }}
      >
        <Link to="/usage" style={footerLinkStyle}>
          Usage et coûts
        </Link>
        {onOpenSettings && (
          <button type="button" onClick={onOpenSettings} aria-keyshortcuts="Control+," style={footerLinkStyle}>
            Réglages
            <span style={{ fontFamily: redesignFont.mono, fontSize: '10px', color: redesignText.label }}>
              CTRL+,
            </span>
          </button>
        )}
      </nav>
    </aside>
  )
}
