/**
 * Enveloppe de la page `/scene` : en-tête, classeur, barre d'état et tiroirs autour de l'Accueil ou de la
 * scène ouverte (`OpenScene`). Elle décide qui voit quoi (droits, téléphone, Focus) ; l'adresse, la vue et
 * la revue ont leur hook (`useSceneAddress`, `useSceneViews`, `useSceneReview`).
 * Une frappe et son enregistrement ne la redessinent pas (`SceneShell.renders.test.tsx`) : elle ne lit
 * ni nœuds, ni liste entière des scènes ; ce qui en dépend a son propre composant ou s'abonne hors rendu.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { selectIsGuest } from '../../../store/authSelectors'
import { useAuthStore } from '../../../store/authStore'
import { useCommandPaletteStore } from '../../../store/commandPaletteStore'
import { useGraphStore } from '../../../store/graphStore'
import { normalizeDialogueFilenameKey } from '../../../utils/formatDialogueTitle'
import { redesignSurface, redesignText } from '../../../theme/redesignTokens'
import type { UnityDialogueMetadata } from '../../../types/api'
import { useOpenSettings } from '../../../hooks/useOpenSettings'
import { SceneBinderDrawer } from './SceneBinderDrawer'
import { useLotAnchor } from '../lot/useSceneLot'
import { useReplyComparisonStore } from '../../../store/replyComparisonStore'
import { SceneBinderRail } from './SceneBinderRail'
import { useSceneBinderLayout } from '../../../hooks/useSceneBinderLayout'
import { useSceneFocus, useSceneFocusKeys } from './useSceneFocus'
import { ScenePaletteHost } from './ScenePaletteHost'
import { SceneListBinder, SceneListHome } from './SceneListViews'
import { useOpenSceneEntry } from './useSceneList'
import { useSceneShortcuts } from './useSceneShortcuts'
import { useSceneAddress } from './useSceneAddress'
import { useSceneReview } from './useSceneReview'
import { useSceneViews } from './useSceneViews'
import { IconNames } from './IconNames'
import { OpenScene } from './OpenScene'
import { SceneDrawers } from './SceneDrawers'
import { SceneHeader } from './SceneHeader'
import { SceneStatusBar } from './SceneStatusBar'
import { SceneLoading } from './SceneLoading'
import { preloadScene, preloadSceneExtras } from './sceneParts'
import { SceneFicheStatusChecker } from './SceneFicheStatusChecker'
import { SceneResumeRecorder } from './SceneResumeRecorder'
import { useDiscussionAvailabilityLoader } from '../../../hooks/useDiscussionAvailability'
import { useDropStaleEditRequest } from '../../../hooks/useDropStaleEditRequest'
import { RenameMechanicHost } from '../mechanics/RenameMechanicHost'
import { ReplyComparisonHost } from '../compare/ReplyComparisonHost'
import { sceneAskScreen } from '../../../utils/askScreens'
import { useDiscussionAccess } from '../discussion/discussionAccess'
import { SCENE_BINDER_QUERY_KEY } from '../../../utils/sceneBinderQuery'
import { useBinderRefreshAfterSave } from './useBinderRefreshAfterSave'
import { useNewScene, useNewSceneStore } from '../../../hooks/useNewScene'
import { useSceneReadOnly } from '../../../hooks/useSceneReadOnly'
import { useSceneAmbiance } from '../../../hooks/useSceneAmbiance'
import { isSampleScene } from '../../../utils/sampleScene'
import { whenIdle } from '../../../utils/whenIdle'

export { SCENE_BINDER_QUERY_KEY }

export const MISSING_SCENE_MESSAGE =
  'Cette scène est introuvable ou a été supprimée. La chercher dans Réglages › Sauvegardes si elle a été supprimée.'
/** Scène fermée ou absente, le serveur n'en dit pas plus ; une session expirée tombe aussi ici. */
export const GUEST_MISSING_SCENE_MESSAGE = 'Cette scène est introuvable, ou demande un compte.'

export function SceneShell() {
  const queryClient = useQueryClient()
  const address = useSceneAddress()
  const { sceneId, view, leaveScene, changeScene } = address

  const { entry: currentEntry, isLoading: scenesLoading, failure: scenesFailure, retrying: scenesRetrying, retry: retryScenes } = useOpenSceneEntry(sceneId)
  // Une scène absente du classeur ne s'ouvre pas : rien n'est chargé, donc rien d'enregistré.
  // Classeur illisible : on laisse le graphe tenter le chargement, il dit lui-même l'échec.
  const canOpenScene = Boolean(sceneId) && (Boolean(currentEntry) || scenesFailure !== null)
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
    leaveScene()
  }, [refreshBinder, leaveScene])

  const openScene = useCallback(
    (scene: UnityDialogueMetadata) => {
      closeDrawer()
      changeScene(scene)
    },
    [closeDrawer, changeScene],
  )

  const views = useSceneViews()
  const { switchView } = views

  const isGuest = useAuthStore(selectIsGuest)
  // Story 20.27 : les réglages sont un écran, plus une modale par-dessus la scène.
  const { openSettings } = useOpenSettings()
  const paletteOpen = useCommandPaletteStore((s) => s.isOpen)
  useEffect(() => {
    if (paletteOpen) closeDrawer()
  }, [paletteOpen, closeDrawer])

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
  useDropStaleEditRequest()

  // Droits, par sorte de tiroir. Au téléphone, sans scène chargée et pour l'invité : aucun. Un lecteur
  // lit les Versions et voit la Discussion verrouillée ; il ne règle ni le Contexte ni le Lot.
  const readingDrawersAllowed = sceneOpen && !layout.compact && !isGuest
  const writingDrawersAllowed = readingDrawersAllowed && !sceneReadOnly

  const discussionAccess = useDiscussionAccess()
  useDiscussionAvailabilityLoader(readingDrawersAllowed && discussionAccess === 'writer')

  // Revue en série (20.12 lot C) : mêmes droits que le tiroir.
  const { reviewShown, closeReview } = useSceneReview(sceneId, writingDrawersAllowed, views.selectView)
  useSceneFocusKeys(canOpenScene && !reviewShown && !layout.compact)
  useEffect(() => {
    useReplyComparisonStore.getState().close()
  }, [sceneId])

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
  const reloadScenes = useCallback(
    () => queryClient.invalidateQueries({ queryKey: SCENE_BINDER_QUERY_KEY }),
    [queryClient],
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
  useLotAnchor(sceneId, view, writingDrawersAllowed)

  const binderProps = {
    isLoading: scenesLoading,
    loadFailure: scenesFailure,
    onRetryLoad: retryScenes,
    retryingLoad: scenesRetrying,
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
          {canOpenScene && sceneId ? (
            <OpenScene
              sceneId={sceneId}
              view={view}
              views={views}
              entry={currentEntry}
              loaded={storeHoldsScene}
              layout={layout}
              focus={{ active: focusActive, toggle: toggleFocus }}
              lotAllowed={writingDrawersAllowed}
              reviewShown={reviewShown}
              onCloseReview={closeReview}
              onDialogueListChanged={refreshBinder}
              onActiveDialogueDeleted={leaveDeletedScene}
            />
          ) : (
            sceneId && !sceneMissing ? (
              <SceneLoading testId="scene-empty-state" />
            ) : (
              <SceneListHome
                isLoading={scenesLoading}
                loadFailure={scenesFailure}
                onRetryLoad={retryScenes}
                retryingLoad={scenesRetrying}
                onCreateScene={createScene}
                creating={newScene.creating}
                createError={newScene.error}
                onOpenScene={address.openSceneFromHome}
                onResumeScene={address.resumeScene}
                notice={sceneMissing ? (isGuest ? GUEST_MISSING_SCENE_MESSAGE : MISSING_SCENE_MESSAGE) : null}
                compact={layout.compact}
                onShownChange={setHomeShown}
                canWrite={!isGuest}
                onScenesChanged={reloadScenes}
                onOpenSceneAt={address.openValidatedScene}
              />
            )
          )}
        </main>
      </div>
      {readingDrawersAllowed && <SceneFicheStatusChecker />}
      {/* L'exemple ne prend pas la place de la dernière scène de l'auteur dans REPRENDRE. */}
      {sceneOpen && sceneId && !isSampleScene(sceneId) && <SceneResumeRecorder key={sceneId} sceneId={sceneId} view={view} />}
      <SceneStatusBar
        hasScene={canOpenScene && storeHoldsScene}
        compact={layout.compact}
        contextDrawerAllowed={writingDrawersAllowed}
        contextButtonRef={contextButtonRef}
        view={view}
        homeShown={homeShown}
        focusActive={focusActive}
        lotDrawerAllowed={writingDrawersAllowed}
        lotButtonRef={lotButtonRef}
      />
      </div>
      <SceneDrawers
        readingAllowed={readingDrawersAllowed}
        contextAllowed={writingDrawersAllowed}
        lotAllowed={writingDrawersAllowed}
        inertRootRef={envelopeRef}
        contextButtonRef={contextButtonRef}
        lotButtonRef={lotButtonRef}
      />
      <IconNames />
      <RenameMechanicHost allowed={writingDrawersAllowed} />
      <ReplyComparisonHost allowed={readingDrawersAllowed} onGoTo={views.goToReply} />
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
        contextDrawerAllowed={writingDrawersAllowed}
        lotDrawerAllowed={writingDrawersAllowed}
      />
    </div>
  )
}
