/**
 * Classeur 252 px d'une scène ouverte (boards `Main` et `Graphe`) : une ligne par
 * dialogue, la plus récente en haut ; liens « Usage et coûts » et « Réglages ».
 * « + », Fiches du GDD et Profils d'auteur arrivent avec leurs stories (lot C, 20.25, 20.27).
 */
import { Link } from 'react-router-dom'
import type { CSSProperties } from 'react'
import type { UnityDialogueMetadata } from '../../../types/api'
import { getDialogueDisplayTitle } from '../../../utils/formatDialogueTitle'
import { isSameScene, sortScenesForBinder } from './sceneRoute'
import {
  redesignAccent,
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
}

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

function replyLabel(scene: UnityDialogueMetadata): string | null {
  const count = scene.reply_count
  if (typeof count !== 'number') return null
  return `${count} ${count === 1 ? 'RÉPLIQUE' : 'RÉPLIQUES'}`
}

export function SceneBinder({
  scenes,
  isLoading,
  loadError,
  currentSceneId,
  onOpenScene,
  onOpenSettings,
}: SceneBinderProps) {
  const sorted = scenes ? sortScenesForBinder(scenes) : []
  const countLabel = scenes
    ? `CLASSEUR — ${scenes.length} ${scenes.length === 1 ? 'SCÈNE' : 'SCÈNES'}`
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
      <div style={{ display: 'flex', alignItems: 'center', minHeight: 28, padding: '14px 14px 9px 20px' }}>
        <span data-testid="scene-binder-count" style={monoLabel}>
          {countLabel}
        </span>
      </div>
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
          <p style={{ margin: 0, padding: '9px 20px', fontSize: '12.5px', color: redesignText.secondary }}>
            Aucune scène : les dialogues enregistrés s'afficheront ici.
          </p>
        )}
        {sorted.length > 0 && (
          <ul aria-label="Scènes" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {sorted.map((scene, index) => {
              const current = isSameScene(scene.filename, currentSceneId)
              const replies = replyLabel(scene)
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
