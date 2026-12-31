/**
 * Classeur 252 px d'une scène ouverte (boards `Main` et `Graphe`) : une ligne par
 * dialogue, la plus récente en haut ; autres écrans en pied (`AppNavFooter`). « + » crée une scène.
 * Lot D : « Replier le classeur » en tête ; le même contenu sert le tiroir (< 1024 px), cibles 44 px.
 */
import { BinderLotLine } from '../lot/BinderLotLine'
import type { CSSProperties } from 'react'
import type { UnityDialogueMetadata } from '../../../types/api'
import { getDialogueDisplayTitle } from '../../../utils/formatDialogueTitle'
import { isSameScene, sceneReplyLabel, sortScenesForBinder } from '../../../utils/sceneRoute'
import { useGraphStore } from '../../../store/graphStore'
import { useAmbianceLevel } from '../../../hooks/useSceneAmbiance'
import { placeTint, tintAccent, type PlaceLike } from '../../../utils/sceneAmbiance'
import { selectWrittenReplyCount } from '../../../utils/writtenReplies'
import { RetryNotice } from '../../shared/RetryNotice'
import { SCENE_TOUCH_TARGET_PX, binderIconButtonStyle } from './binderStyles'
import { AppNavFooter } from '../../layout/AppNavFooter'
import {
  redesignAccent,
  redesignFont,
  redesignAmbiance,
  redesignHairline,
  redesignText,
} from '../../../theme/redesignTokens'

export interface SceneBinderProps {
  scenes: UnityDialogueMetadata[] | null
  isLoading: boolean
  loadFailure: string | null
  onRetryLoad: () => void
  retryingLoad?: boolean
  currentSceneId: string | null
  onOpenScene: (scene: UnityDialogueMetadata) => void
  /** Absent pour l'invité : pas de « + ». */
  onCreateScene?: () => void
  creating?: boolean
  createError?: string | null
  /** Bouton de repli en tête du classeur (rail au-dessus de 1024 px, fermeture du tiroir). */
  onCollapse?: () => void
  collapseLabel?: string
  /** Tiroir sous 1024 px : pleine largeur du panneau, cibles de 44 px. */
  variant?: 'aside' | 'drawer'
}

export const SCENE_BINDER_EMPTY_TEXT = "Les scènes s'afficheront ici, la plus récente en haut."

const monoLabel: CSSProperties = {
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.12em',
  color: redesignText.label,
}

/**
 * Point de teinte d'une scène (story 20.20, board `Ambiance`) : la teinte de son lieu, ou un rond en
 * pointillé tant que la scène n'a pas de lieu. Décoratif, comme au board : le lieu se lit dans la fiche.
 */
function BinderTintDot({ place }: { place: PlaceLike | null }) {
  const tint = placeTint(place)
  return (
    <span
      aria-hidden="true"
      data-testid="scene-binder-tint"
      data-tint={tint ?? undefined}
      style={{
        width: 7,
        height: 7,
        marginTop: 6,
        boxSizing: 'border-box',
        borderRadius: 99,
        background: tint ? tintAccent(tint) : 'transparent',
        border: tint ? 'none' : `1px dashed ${redesignAmbiance.dashed}`,
      }}
    />
  )
}

export function SceneBinder({
  scenes,
  isLoading,
  loadFailure,
  onRetryLoad,
  retryingLoad = false,
  currentSceneId,
  onOpenScene,
  onCreateScene,
  creating = false,
  createError = null,
  onCollapse,
  collapseLabel = 'Replier le classeur',
  variant = 'aside',
}: SceneBinderProps) {
  const drawer = variant === 'drawer'
  const buttonSize = drawer ? SCENE_TOUCH_TARGET_PX : 28
  const touchRow: CSSProperties = drawer ? { minHeight: SCENE_TOUCH_TARGET_PX } : {}
  const sorted = scenes ? sortScenesForBinder(scenes) : []
  const { shown: ambianceShown } = useAmbianceLevel()
  // La scène ouverte suit sa fiche en direct ; les autres, le listing (relu à l'enregistrement).
  const openDocumentId = useGraphStore((state) => state.documentId)
  const openPlace = useGraphStore((state) => (state.scene ? state.scene.place : undefined))
  // Compte en direct lui aussi : une scène neuve afficherait « 0 RÉPLIQUE » jusqu'à la relecture de la liste.
  const openReplyCount = useGraphStore((state) => (state.isLoading ? null : selectWrittenReplyCount(state)))
  const isOpen = (scene: UnityDialogueMetadata) => Boolean(openDocumentId && isSameScene(scene.filename, openDocumentId))
  const livePlace = (scene: UnityDialogueMetadata): PlaceLike | null =>
    openPlace !== undefined && isOpen(scene)
      ? openPlace
      : scene.place_name
        ? { name: scene.place_name, tint: scene.place_tint }
        : null
  const countLabel = scenes
    ? `CLASSEUR — ${scenes.length} ${scenes.length <= 1 ? 'SCÈNE' : 'SCÈNES'}`
    : 'CLASSEUR'

  return (
    <aside
      // Dans le tiroir, c'est le dialogue qui porte le nom : un seul repère « Classeur ».
      aria-label={drawer ? undefined : 'Classeur'}
      data-testid={drawer ? 'scene-binder-drawer-content' : 'scene-binder'}
      style={{
        width: drawer ? '100%' : 252,
        flex: drawer ? 1 : 'none',
        boxSizing: 'border-box',
        borderRight: drawer ? 'none' : `1px solid ${redesignHairline.standard}`,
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
        <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          {onCreateScene && (
            <button
              type="button"
              aria-label="Nouvelle scène"
              aria-keyshortcuts="Alt+N"
              data-testid="scene-binder-new"
              onClick={onCreateScene}
              disabled={creating}
              aria-busy={creating || undefined}
              style={{ ...binderIconButtonStyle(buttonSize), cursor: creating ? 'progress' : 'pointer' }}
            >
              +
            </button>
          )}
          {onCollapse && (
            <button
              type="button"
              aria-label={collapseLabel}
              data-testid="scene-binder-collapse"
              onClick={onCollapse}
              style={binderIconButtonStyle(buttonSize)}
            >
              <span aria-hidden="true">{drawer ? '×' : '‹'}</span>
            </button>
          )}
        </span>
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
        {loadFailure && !scenes && (
          <RetryNotice message={loadFailure} onRetry={onRetryLoad} busy={retryingLoad} style={{ padding: '9px 20px' }} />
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
              const replies = sceneReplyLabel(isOpen(scene) && openReplyCount !== null ? openReplyCount : scene.reply_count)
              const rowText = (
                <>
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
                    {current && <BinderLotLine />}
                </>
              )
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
                      ...(ambianceShown
                        ? { display: 'grid', gridTemplateColumns: '8px minmax(0, 1fr)', columnGap: 11, padding: '9px 20px 9px 18px', alignItems: 'start' }
                        : { display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 3, padding: '9px 20px' }),
                      ...touchRow,
                      justifyContent: 'center',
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
                    {ambianceShown ? (
                      <>
                        <BinderTintDot place={livePlace(scene)} />
                        <span style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>{rowText}</span>
                      </>
                    ) : (
                      rowText
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
      <AppNavFooter touch={drawer} />
    </aside>
  )
}
