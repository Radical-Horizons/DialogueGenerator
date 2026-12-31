/** Scène ouverte : fiche, barre de vue, puis le graphe et, par-dessus lui, le Script, la partie ou la revue. */
import { useState } from 'react'
import type { SceneBinderLayout } from '../../../hooks/useSceneBinderLayout'
import { selectIsGuest } from '../../../store/authSelectors'
import { useAuthStore } from '../../../store/authStore'
import { useDrawerStore } from '../../../store/drawerStore'
import { sceneIdFromFilename, type SceneView } from '../../../utils/sceneRoute'
import { GraphHistoryAnnouncer } from '../../graph/GraphHistoryAnnouncer'
import { GraphSaveStatusAnnouncer } from '../../graph/GraphSaveStatusAnnouncer'
import { JournalRecoveryBanner } from '../../graph/JournalRecoveryBanner'
import { ViewErrorBoundary } from '../../shared/AppErrorBoundary'
import { UnplacedTexts } from '../slot/UnplacedTexts'
import { GraphEditor, PlayView, SceneLotReview, SceneSheetBar, ScriptView } from './sceneParts'
import { SceneReadOnlyNote } from './SceneReadOnlyNote'
import { SceneToastRegion } from './SceneToastRegion'
import { SceneViewBar } from './SceneViewBar'
import type { OpenSceneEntry } from './useSceneList'
import type { useSceneViews } from './useSceneViews'

const openLotDrawer = () => useDrawerStore.getState().openDrawer({ kind: 'lot' })

interface OpenSceneProps {
  sceneId: string
  view: SceneView
  views: ReturnType<typeof useSceneViews>
  /** Ligne du classeur ; absente quand il est illisible. */
  entry: OpenSceneEntry | null
  /** Le document chargé est bien celui de cette scène. */
  loaded: boolean
  layout: Pick<SceneBinderLayout, 'compact' | 'tier'>
  focus: { active: boolean; toggle: () => void }
  lotAllowed: boolean
  reviewShown: boolean
  onCloseReview: () => void
  onDialogueListChanged: () => void
  onActiveDialogueDeleted: () => void
}

export function OpenScene({
  sceneId,
  view,
  views,
  entry,
  loaded,
  layout,
  focus,
  lotAllowed,
  reviewShown,
  onCloseReview,
  onDialogueListChanged,
  onActiveDialogueDeleted,
}: OpenSceneProps) {
  const [viewBarSlot, setViewBarSlot] = useState<HTMLDivElement | null>(null)
  const [noticeSlot, setNoticeSlot] = useState<HTMLDivElement | null>(null)
  const [crumbSlot, setCrumbSlot] = useState<HTMLDivElement | null>(null)
  const [toolsSlot, setToolsSlot] = useState<HTMLDivElement | null>(null)
  const isGuest = useAuthStore(selectIsGuest)
  const reading = view === 'script' || view === 'jouer'
  const replyCount = entry?.replyCount ?? null

  return (
    <>
      {loaded && !focus.active && (
        <ViewErrorBoundary title="La fiche de scène s'est arrêtée">
          <SceneSheetBar />
        </ViewErrorBoundary>
      )}
      <SceneViewBar
        view={view}
        onSelectView={views.switchView}
        actionsSlotRef={setViewBarSlot}
        withActions={!isGuest}
        // Au téléphone, les commandes du Graphe prennent toute la rangée.
        crumbSlotRef={layout.compact && !reading ? undefined : setCrumbSlot}
        toolsSlotRef={reading ? setToolsSlot : undefined}
        compact={layout.compact}
        readingTools={view === 'script' && !reviewShown && !layout.compact}
        focusActive={focus.active}
        onToggleFocus={focus.toggle}
      />
      <SceneReadOnlyNote />
      {loaded && <UnplacedTexts />}
      <div ref={setNoticeSlot} style={{ flex: 'none' }} />
      <GraphHistoryAnnouncer />
      <GraphSaveStatusAnnouncer />
      <div style={{ flex: 1, minHeight: 0, minWidth: 0, display: 'flex', position: 'relative' }}>
        {/* Masqué hors Graphe, jamais démonté : c'est lui qui charge et enregistre la scène. Un message
            ou une annonce y serait invisible en Script : sa place est ici, au-dessus des vues.
            Aucune attente (`Suspense`) ne doit remonter plus haut que lui : voir `sceneParts`. */}
        <div
          data-testid="scene-graph-pane"
          style={{
            flex: 1,
            minHeight: 0,
            minWidth: 0,
            display: view === 'graphe' && !reviewShown ? 'flex' : 'none',
          }}
        >
          <GraphEditor
            routeDialogueId={entry ? sceneIdFromFilename(entry.filename) : sceneId}
            sceneViewBarSlot={viewBarSlot}
            sceneCrumbSlot={crumbSlot}
            sceneNoticeSlot={noticeSlot}
            sceneView={reviewShown ? 'script' : view}
            sceneReplyCount={replyCount}
            onShowGraphView={views.showGraphView}
            onDialogueListChanged={onDialogueListChanged}
            onActiveDialogueDeleted={onActiveDialogueDeleted}
          />
        </div>
        {reviewShown && (
          <ViewErrorBoundary title="La revue s'est arrêtée">
            <SceneLotReview onClose={onCloseReview} />
          </ViewErrorBoundary>
        )}
        {view === 'script' && !reviewShown && (
          <ViewErrorBoundary title="Le Script s'est arrêté">
            <ScriptView
              sceneId={sceneId}
              loaded={loaded}
              replyCount={replyCount}
              tier={layout.tier}
              crumbSlot={crumbSlot}
              threadSlot={toolsSlot}
              onOpenInGraph={views.openInGraph}
              onOpenLot={lotAllowed ? openLotDrawer : undefined}
              focusActive={focus.active}
            />
          </ViewErrorBoundary>
        )}
        {view === 'jouer' && !reviewShown && (
          <ViewErrorBoundary title="La vue Jouer s'est arrêtée">
            <PlayView
              sceneId={sceneId}
              loaded={loaded}
              replyCount={replyCount}
              crumbSlot={crumbSlot}
              toolsSlot={toolsSlot}
              onOpenInScript={views.openInScript}
              onOpenInGraph={views.openPlayedInGraph}
              compact={layout.compact}
            />
          </ViewErrorBoundary>
        )}
        <JournalRecoveryBanner />
        <SceneToastRegion />
      </div>
    </>
  )
}
