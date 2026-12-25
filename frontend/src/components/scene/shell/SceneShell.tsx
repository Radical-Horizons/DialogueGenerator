/**
 * Enveloppe d'une scène ouverte (story 20.5, lot A ; boards `Main` et `Graphe`) :
 * en-tête 48 px, classeur 252 px, fiche, barre de vue, barre d'état 28 px, autour du
 * graphe existant. Route `/scene?scene=<id>&vue=graphe` : l'adresse fait foi.
 * Story 20.6 : vue Script ; le graphe reste monté (document, autosave, ↶ ↷, Actions ▾) mais masqué.
 * Lot D : classeur en rail ou en tiroir selon la largeur, CTRL+\ (classeur et fiche repliés).
 * Story 20.10 : bandeau de lecture seule et région de toasts montés une fois au-dessus des deux
 * vues ; chargement en filets pour la liste des scènes comme pour la scène.
 * Story 20.26 (lot A) : tant qu'une scène est ouverte, sa reprise est gardée pour l'Accueil.
 * Lot C : l'Accueil relit le classeur après une suppression et ouvre une scène depuis le rapport
 * de validation, sur son nœud fautif.
 * Une frappe et son enregistrement ne la redessinent pas (`SceneShell.renders.test.tsx`) : elle ne lit
 * ni nœuds, ni liste entière des scènes ; ce qui en dépend a son propre composant ou s'abonne hors rendu.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '../../../store/authStore'
import { useCommandPaletteStore } from '../../../store/commandPaletteStore'
import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { normalizeDialogueFilenameKey } from '../../../utils/formatDialogueTitle'
import { redesignSurface, redesignText } from '../../../theme/redesignTokens'
import type { UnityDialogueMetadata } from '../../../types/api'
import { useOpenSettings } from '../../../hooks/useOpenSettings'
import { SceneBinderDrawer } from './SceneBinderDrawer'
import { useLotAnchor } from '../lot/useSceneLot'
import { useDrawerStore } from '../../../store/drawerStore'
import { useReplyComparisonStore } from '../../../store/replyComparisonStore'
import { useSceneLotStore } from '../../../store/sceneLotStore'
import { SceneBinderRail } from './SceneBinderRail'
import { useSceneBinderLayout } from '../../../hooks/useSceneBinderLayout'
import { useSceneFocus, useSceneFocusKeys } from './useSceneFocus'
import { ScenePaletteHost } from './ScenePaletteHost'
import { SceneListBinder, SceneListHome } from './SceneListViews'
import { useOpenSceneEntry } from './useSceneList'
import { useSceneShortcuts } from './useSceneShortcuts'
import { useSceneViews } from './useSceneViews'
import { SceneDrawers } from './SceneDrawers'
import { SceneHeader } from './SceneHeader'
import { SceneStatusBar } from './SceneStatusBar'
import { SceneViewBar } from './SceneViewBar'
import { ViewErrorBoundary } from '../../shared/AppErrorBoundary'
import { SceneLoading } from './SceneLoading'
import {
  GraphEditor,
  PlayView,
  preloadScene,
  preloadSceneExtras,
  SceneLotReview,
  SceneSheetBar,
  ScriptView,
} from './sceneParts'
import { SceneReadOnlyNote } from './SceneReadOnlyNote'
import { JournalRecoveryBanner } from '../../graph/JournalRecoveryBanner'
import { UnplacedTexts } from '../slot/UnplacedTexts'
import { SceneFicheStatusChecker } from './SceneFicheStatusChecker'
import { SceneResumeRecorder } from './SceneResumeRecorder'
import { SceneToastRegion } from './SceneToastRegion'
import { useDiscussionAvailabilityLoader } from '../../../hooks/useDiscussionAvailability'
import { RenameMechanicHost } from '../mechanics/RenameMechanicHost'
import { ReplyComparisonHost } from '../compare/ReplyComparisonHost'
import { sceneAskScreen } from '../../../utils/askScreens'
import { useDiscussionAccess } from '../discussion/discussionAccess'
import { SCENE_BINDER_QUERY_KEY } from '../../../utils/sceneBinderQuery'
import { useBinderRefreshAfterSave } from './useBinderRefreshAfterSave'
import { useNewScene, useNewSceneStore } from '../../../hooks/useNewScene'
import { useSceneReadOnly } from '../../../hooks/useSceneReadOnly'
import { useSceneAmbiance } from '../../../hooks/useSceneAmbiance'
import type { SceneResume } from '../../../utils/sceneResume'
import { setPendingValidationFocus } from '../../../utils/pendingValidationFocus'
import { buildSceneHref, isSameScene, readSceneLocation, sceneIdFromFilename } from '../../../utils/sceneRoute'
import { whenIdle } from '../../../utils/whenIdle'

export { SCENE_BINDER_QUERY_KEY }

export const MISSING_SCENE_MESSAGE = 'Cette scène est introuvable ou a été supprimée.'

const openLotDrawer = () => useDrawerStore.getState().openDrawer({ kind: 'lot' })

export function SceneShell() {
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { sceneId, view, viewCorrected } = readSceneLocation(searchParams)

  // Sans vue, ou vue inconnue : vue Graphe, adresse corrigée sans entrée d'historique.
  useEffect(() => {
    if (!viewCorrected) return
    const next = new URLSearchParams(searchParams)
    next.set('vue', view)
    setSearchParams(next, { replace: true })
  }, [viewCorrected, view, searchParams, setSearchParams])

  const { entry: currentEntry, isLoading: scenesLoading, isError: scenesFailed } = useOpenSceneEntry(sceneId)
  // Une scène absente du classeur ne s'ouvre pas : rien n'est chargé, donc rien d'enregistré.
  // Classeur illisible : on laisse le graphe tenter le chargement, il dit lui-même l'échec.
  const canOpenScene = Boolean(sceneId) && (Boolean(currentEntry) || scenesFailed)
  const sceneMissing = Boolean(sceneId) && !canOpenScene && !scenesLoading

  // Mode Focus (story 20.16) : seulement sur une scène ouverte ; l'Accueil garde son classeur.
  const sceneFocus = useSceneFocus(sceneId)
  const focusActive = sceneFocus.active && canOpenScene
  const layout = useSceneBinderLayout(focusActive)
  const { closeDrawer } = layout
  // Pied de l'Accueil (« n SUR N AFFICHÉES »), rapporté par `SceneHome` tant qu'il est monté.
  const [homeShown, setHomeShown] = useState<string | null>(null)

  const refreshBinder = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: SCENE_BINDER_QUERY_KEY })
  }, [queryClient])

  // Chaque enregistrement automatique change le nombre de répliques et l'ordre du classeur.
  useBinderRefreshAfterSave(sceneId, refreshBinder)

  const leaveDeletedScene = useCallback(() => {
    refreshBinder()
    const next = new URLSearchParams(searchParams)
    next.delete('scene')
    setSearchParams(next, { replace: true })
  }, [refreshBinder, searchParams, setSearchParams])

  const openScene = useCallback(
    (scene: UnityDialogueMetadata) => {
      closeDrawer()
      if (isSameScene(scene.filename, sceneId)) return
      const next = new URLSearchParams(searchParams)
      next.set('scene', sceneIdFromFilename(scene.filename))
      next.set('vue', view)
      setSearchParams(next)
    },
    [searchParams, setSearchParams, view, sceneId, closeDrawer],
  )

  // Enregistrement refusé avant de changer de scène : l'adresse revient à la scène affichée.
  const routeDialogueRevert = useGraphViewStore((s) => s.routeDialogueRevert)
  useEffect(() => {
    if (!routeDialogueRevert) return
    useGraphViewStore.getState().clearRouteDialogueRevert()
    const next = new URLSearchParams(searchParams)
    next.set('scene', sceneIdFromFilename(routeDialogueRevert))
    setSearchParams(next, { replace: true })
  }, [routeDialogueRevert, searchParams, setSearchParams])

  const { selectView, switchView, showGraphView, openInGraph, openPlayedInGraph, openInScript, goToReply } =
    useSceneViews()

  // Même règle que la pastille de compte : sans session écrivain, pas de réglages.
  const isGuest = useAuthStore((s) => !(s.isAuthenticated && s.user && s.user.role !== 'guest'))
  // Story 20.27 : les réglages sont un écran, plus une modale par-dessus la scène.
  const { openSettings } = useOpenSettings()
  const paletteOpen = useCommandPaletteStore((s) => s.isOpen)
  useEffect(() => {
    if (paletteOpen) closeDrawer()
  }, [paletteOpen, closeDrawer])

  const [viewBarSlot, setViewBarSlot] = useState<HTMLDivElement | null>(null)
  const [exportBannerSlot, setExportBannerSlot] = useState<HTMLDivElement | null>(null)
  const [crumbSlot, setCrumbSlot] = useState<HTMLDivElement | null>(null)
  const [toolsSlot, setToolsSlot] = useState<HTMLDivElement | null>(null)

  const toggleFocus = sceneFocus.toggle
  const binderButtonRef = useRef<HTMLButtonElement>(null)
  const contextButtonRef = useRef<HTMLButtonElement>(null)
  const lotButtonRef = useRef<HTMLButtonElement>(null)
  const sceneReadOnly = useSceneReadOnly()
  const envelopeRef = useRef<HTMLDivElement>(null)

  const storeDocumentId = useGraphStore((s) => s.documentId)
  const storeTitle = useGraphStore((s) => s.document?.title)
  const storeHoldsScene =
    Boolean(sceneId) &&
    Boolean(storeDocumentId) &&
    normalizeDialogueFilenameKey(storeDocumentId ?? '') === normalizeDialogueFilenameKey(sceneId ?? '')
  // Ambiance (story 20.20) : halo de la teinte du lieu sur la zone de lecture, scène ouverte seulement.
  const ambiance = useSceneAmbiance()
  const mainWash = canOpenScene && storeHoldsScene ? (ambiance.washes?.main ?? null) : null
  const sceneTitle = !canOpenScene
    ? null
    : storeHoldsScene && typeof storeTitle === 'string' && storeTitle.trim()
      ? storeTitle.trim()
      : (currentEntry?.title ?? sceneId)

  const sceneOpen = canOpenScene && storeHoldsScene
  useSceneShortcuts({ view, switchView, sceneOpen, isGuest, openSettings })

  // Droits, par sorte de tiroir. Au téléphone et sans scène chargée : aucun. Un invité et un lecteur
  // lisent les Versions et voient la Discussion verrouillée ; ils ne règlent ni le Contexte ni le Lot.
  const readingDrawersAllowed = sceneOpen && !layout.compact
  const contextDrawerAllowed = readingDrawersAllowed && !sceneReadOnly
  const lotDrawerAllowed = contextDrawerAllowed && !isGuest

  const discussionAccess = useDiscussionAccess()
  useDiscussionAvailabilityLoader(readingDrawersAllowed && discussionAccess === 'writer')

  // Revue en série (20.12 lot C) : mêmes droits que le tiroir (ni invité, ni lecture seule, ni téléphone).
  const reviewOpen = useSceneLotStore((s) => s.reviewOpen)
  const reviewShown = reviewOpen && lotDrawerAllowed
  useSceneFocusKeys(canOpenScene && !reviewShown && !layout.compact)
  useEffect(() => {
    if (!lotDrawerAllowed) useSceneLotStore.getState().closeReview()
  }, [lotDrawerAllowed])
  useEffect(() => {
    useSceneLotStore.getState().closeReview()
    useReplyComparisonStore.getState().close()
  }, [sceneId])
  // Déjà refermée par une vue choisie entre-temps : cette vue reste.
  const closeReview = useCallback(() => {
    if (!useSceneLotStore.getState().reviewOpen) return
    selectView('script')
  }, [selectView])

  const replyCount = currentEntry?.replyCount ?? null

  const newScene = useNewScene()
  // Un échec de création ne survit ni à un changement de scène ni à la sortie de l'enveloppe.
  useEffect(() => {
    useNewSceneStore.getState().clearError()
    return () => useNewSceneStore.getState().clearError()
  }, [sceneId])
  const createScene = newScene.canCreate
    ? () => {
        closeDrawer()
        void newScene.createNewScene()
      }
    : undefined
  // Accueil : clic sur une scène = vue Graphe, quelle que soit la vue de l'adresse.
  const openSceneFromHome = useCallback(
    (scene: UnityDialogueMetadata) => navigate(buildSceneHref(scene.filename)),
    [navigate],
  )
  // Rapport de validation : la scène en vue Graphe ; `useDialogueLoader` y sélectionne le nœud.
  const openValidatedScene = useCallback(
    (documentId: string, focusNodeId?: string) => {
      setPendingValidationFocus(focusNodeId)
      navigate(buildSceneHref(documentId))
    },
    [navigate],
  )
  const reloadScenes = useCallback(
    () => queryClient.invalidateQueries({ queryKey: SCENE_BINDER_QUERY_KEY }),
    [queryClient],
  )
  // « REPRENDRE » : la scène dans la vue où elle a été laissée ; le Script y relit son chemin gardé.
  const resumeScene = useCallback(
    (resume: SceneResume) => navigate(buildSceneHref(resume.sceneId, resume.view)),
    [navigate],
  )

  // Adresse d'une scène : ses morceaux partent sans attendre la liste. Accueil : une fois affiché, au repos.
  const homeReady = !sceneId && !scenesLoading
  useEffect(() => {
    if (sceneId) void preloadScene()
    else if (homeReady) return whenIdle(() => void preloadScene())
  }, [sceneId, homeReady])
  useEffect(() => {
    if (sceneOpen) return whenIdle(() => void preloadSceneExtras())
  }, [sceneOpen])
  useLotAnchor(sceneId, view, lotDrawerAllowed)

  const binderProps = {
    isLoading: scenesLoading,
    loadError: scenesFailed,
    currentSceneId: canOpenScene ? sceneId : null,
    onOpenScene: openScene,
    showAccountLinks: !isGuest,
    onCreateScene: createScene,
    creating: newScene.creating,
    createError: canOpenScene ? newScene.error : null,
  }

  return (
    <div
      data-testid="scene-shell"
      style={{
        width: '100vw',
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        background: redesignSurface.base,
        color: redesignText.body,
      }}
    >
      {/* Tout sauf les tiroirs : `inert` tant que l'un d'eux est ouvert (`useModalDrawer`). */}
      <div ref={envelopeRef} data-testid="scene-envelope" style={{ display: 'contents' }}>
      <SceneHeader
        dimmed={focusActive}
        sceneTitle={sceneTitle}
        onOpenBinder={layout.binderMode === 'drawer' ? layout.openBinder : undefined}
        binderOpen={layout.drawerOpen}
        binderButtonRef={binderButtonRef}
        compact={layout.compact}
        sceneOpen={canOpenScene}
      />
      <div style={{ flex: 1, minHeight: 0, minWidth: 0, display: 'flex' }}>
        {layout.binderMode === 'open' && (
          <SceneListBinder {...binderProps} onCollapse={layout.collapseBinder} />
        )}
        {layout.binderMode === 'rail' && (
          <SceneBinderRail
            onOpen={layout.openBinder}
            onCreateScene={createScene}
            creating={newScene.creating}
          />
        )}
        <main
          aria-label="Scène"
          data-testid="scene-main"
          data-ambiance-tint={mainWash ? (ambiance.tint ?? undefined) : undefined}
          style={{
            flex: 1,
            minWidth: 0,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            ...(mainWash && { background: mainWash }),
          }}
        >
          {canOpenScene ? (
            <>
              {storeHoldsScene && !focusActive && (
                <ViewErrorBoundary title="La fiche de scène s'est arrêtée">
                  <SceneSheetBar />
                </ViewErrorBoundary>
              )}
              <SceneViewBar
                view={view}
                onSelectView={switchView}
                actionsSlotRef={setViewBarSlot}
                crumbSlotRef={view === 'script' || view === 'jouer' ? setCrumbSlot : undefined}
                toolsSlotRef={view === 'script' || view === 'jouer' ? setToolsSlot : undefined}
                compact={layout.compact}
                readingTools={view === 'script' && !reviewShown && !layout.compact}
                focusActive={focusActive}
                onToggleFocus={toggleFocus}
              />
              <SceneReadOnlyNote />
              {storeHoldsScene && <JournalRecoveryBanner />}
              <div ref={setExportBannerSlot} style={{ flex: 'none' }} />
              {storeHoldsScene && <UnplacedTexts />}
              <div style={{ flex: 1, minHeight: 0, minWidth: 0, display: 'flex', position: 'relative' }}>
                {/* Masqué hors Graphe, jamais démonté : c'est lui qui charge et enregistre la scène.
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
                    routeDialogueId={
                      currentEntry ? sceneIdFromFilename(currentEntry.filename) : (sceneId ?? undefined)
                    }
                    sceneViewBarSlot={viewBarSlot}
                    exportBannerSlot={exportBannerSlot}
                    sceneView={reviewShown ? 'script' : view}
                    sceneReplyCount={replyCount}
                    onShowGraphView={showGraphView}
                    onDialogueListChanged={refreshBinder}
                    onActiveDialogueDeleted={leaveDeletedScene}
                  />
                </div>
                {reviewShown && (
                  <ViewErrorBoundary title="La revue s'est arrêtée">
                    <SceneLotReview onClose={closeReview} />
                  </ViewErrorBoundary>
                )}
                {view === 'script' && sceneId && !reviewShown && (
                  <ViewErrorBoundary title="Le Script s'est arrêté">
                    <ScriptView
                      sceneId={sceneId}
                      loaded={storeHoldsScene}
                      replyCount={replyCount}
                      tier={layout.tier}
                      crumbSlot={crumbSlot}
                      threadSlot={toolsSlot}
                      onOpenInGraph={openInGraph}
                      onOpenLot={lotDrawerAllowed ? openLotDrawer : undefined}
                      focusActive={focusActive}
                    />
                  </ViewErrorBoundary>
                )}
                {view === 'jouer' && sceneId && !reviewShown && (
                  <ViewErrorBoundary title="La vue Jouer s'est arrêtée">
                    <PlayView
                      sceneId={sceneId}
                      loaded={storeHoldsScene}
                      replyCount={replyCount}
                      crumbSlot={crumbSlot}
                      toolsSlot={toolsSlot}
                      onOpenInScript={openInScript}
                      onOpenInGraph={openPlayedInGraph}
                      compact={layout.compact}
                    />
                  </ViewErrorBoundary>
                )}
                <SceneToastRegion />
              </div>
            </>
          ) : (
            sceneId && !sceneMissing ? (
              <SceneLoading testId="scene-empty-state" />
            ) : (
              <SceneListHome
                isLoading={scenesLoading}
                loadError={scenesFailed}
                onCreateScene={createScene}
                creating={newScene.creating}
                createError={newScene.error}
                onOpenScene={openSceneFromHome}
                onResumeScene={resumeScene}
                notice={sceneMissing ? MISSING_SCENE_MESSAGE : null}
                compact={layout.compact}
                onShownChange={setHomeShown}
                canWrite={!isGuest}
                onScenesChanged={reloadScenes}
                onOpenSceneAt={openValidatedScene}
              />
            )
          )}
        </main>
      </div>
      {sceneOpen && !layout.compact && <SceneFicheStatusChecker />}
      {sceneOpen && sceneId && <SceneResumeRecorder key={sceneId} sceneId={sceneId} view={view} />}
      <SceneStatusBar
        hasScene={canOpenScene && storeHoldsScene}
        compact={layout.compact}
        contextDrawerAllowed={contextDrawerAllowed}
        contextButtonRef={contextButtonRef}
        view={view}
        homeShown={homeShown}
        focusActive={focusActive}
        lotDrawerAllowed={lotDrawerAllowed}
        lotButtonRef={lotButtonRef}
      />
      </div>
      <SceneDrawers
        readingAllowed={readingDrawersAllowed}
        contextAllowed={contextDrawerAllowed}
        lotAllowed={lotDrawerAllowed}
        inertRootRef={envelopeRef}
        contextButtonRef={contextButtonRef}
        lotButtonRef={lotButtonRef}
      />
      <RenameMechanicHost allowed={lotDrawerAllowed} />
      <ReplyComparisonHost allowed={readingDrawersAllowed} onGoTo={goToReply} />
      {layout.drawerOpen && (
        <SceneBinderDrawer
          onClose={layout.closeDrawer}
          returnFocusRef={binderButtonRef}
          inertRootRef={envelopeRef}
        >
          <SceneListBinder
            {...binderProps}
            variant="drawer"
            onCollapse={layout.closeDrawer}
            collapseLabel="Fermer le classeur"
          />
        </SceneBinderDrawer>
      )}
      <ScenePaletteHost
        askScreen={homeShown || !sceneOpen ? 'accueil' : sceneAskScreen(view)}
        sceneId={sceneId}
        view={view}
        sceneOpen={sceneOpen}
        switchView={switchView}
        toggleFocus={toggleFocus}
        openSettings={openSettings}
        isGuest={isGuest}
        canCreateScene={newScene.canCreate}
        createNewScene={newScene.createNewScene}
        readingDrawersAllowed={readingDrawersAllowed}
        contextDrawerAllowed={contextDrawerAllowed}
        lotDrawerAllowed={lotDrawerAllowed}
      />
    </div>
  )
}
