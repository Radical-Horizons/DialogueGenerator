/**
 * Enveloppe d'une scène ouverte (story 20.5, lot A ; boards `Main` et `Graphe`) :
 * en-tête 48 px, classeur 252 px, fiche, barre de vue, barre d'état 28 px, autour du
 * graphe existant. Route `/scene?scene=<id>&vue=graphe` : l'adresse fait foi.
 * Story 20.6 : vue Script ; le graphe reste monté (document, autosave, ↶ ↷, Actions ▾) mais masqué.
 * Lot D : classeur en rail ou en tiroir selon la largeur, CTRL+\ (classeur et fiche repliés).
 * Story 20.7, lot B : changer de vue (barre, ALT+1/2, palette) garde le même chemin — la
 * dernière réplique lue est sélectionnée dans le graphe, la carte sélectionnée devient le chemin.
 * Story 20.10 : bandeau de lecture seule et région de toasts montés une fois au-dessus des deux
 * vues ; chargement en filets pour la liste des scènes comme pour la scène.
 * Story 20.24 (lot A) : vue Jouer (ALT+3) ; la partie recopie son chemin dans le Script.
 * Story 20.26 (lot A) : tant qu'une scène est ouverte, sa reprise est gardée pour l'Accueil.
 * Lot C : l'Accueil relit le classeur après une suppression et ouvre une scène depuis le rapport
 * de validation, sur son nœud fautif.
 * Story 20.12 lot B : tiroir Lot (CTRL+MAJ+↵, barre d'état, Fil du Script, palette), un seul
 * tiroir à la fois avec Contexte ; ni invité, ni téléphone, ni lecture seule.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as unityDialoguesAPI from '../../../api/unityDialogues'
import { useAuthStore } from '../../../store/authStore'
import { useCommandPaletteStore } from '../../../store/commandPaletteStore'
import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { playingAt } from '../../../store/playStore'
import { useKeyboardShortcuts } from '../../../hooks/useKeyboardShortcuts'
import { getDialogueDisplayTitle, normalizeDialogueFilenameKey } from '../../../utils/formatDialogueTitle'
import { redesignSurface, redesignText } from '../../../theme/redesignTokens'
import type { UnityDialogueMetadata } from '../../../types/api'
import { ScenePalette } from '../palette/ScenePalette'
import { openScenePaletteUnlessSelection } from '../palette/paletteCommands'
import type { PaletteCommand } from '../../../store/commandPaletteStore'
import { FICHES_PATH } from '../../fiches/gddFichesModel'
import { profilesHref } from '../../profiles/profilesModel'
import { useOpenSettings } from '../../../hooks/useOpenSettings'
import { SceneBinder } from './SceneBinder'
import { SceneBinderDrawer } from './SceneBinderDrawer'
import { LOT_LABELS } from '../lot/sceneLotModel'
import { useLotAnchor, useLotPendingCount, useOpenSceneLot } from '../lot/useSceneLot'
import { useSceneLotStore } from '../../../store/sceneLotStore'
import { SceneBinderRail } from './SceneBinderRail'
import { useSceneBinderLayout } from './useSceneBinderLayout'
import { useSceneFocus, useSceneFocusKeys } from './useSceneFocus'
import { SceneHeader } from './SceneHeader'
import { SceneStatusBar } from './SceneStatusBar'
import { SceneViewBar } from './SceneViewBar'
import { SceneHome } from './SceneHome'
import { DrawerErrorBoundary, ViewErrorBoundary } from '../../shared/AppErrorBoundary'
import { SceneLoading } from './SceneLoading'
import {
  DiscussionDrawer,
  GraphEditor,
  PlayView,
  preloadScene,
  preloadSceneExtras,
  SceneContextDrawer,
  SceneLotDrawer,
  SceneLotReview,
  SceneSheetBar,
  SceneVersionsDrawer,
  ScriptView,
  VersionsDrawer,
} from './sceneParts'
import { SceneReadOnlyNote } from './SceneReadOnlyNote'
import { JournalRecoveryBanner } from '../../graph/JournalRecoveryBanner'
import { UnplacedTexts } from '../slot/UnplacedTexts'
import { SceneFicheStatusChecker } from './SceneFicheStatusChecker'
import { SceneResumeRecorder } from './SceneResumeRecorder'
import { SceneToastRegion } from './SceneToastRegion'
import { readScriptPath, useScriptPath, useScriptPathStore } from '../../../store/scriptPathStore'
import { useDiscussionStore } from '../../../store/discussionStore'
import { useDiscussionAvailabilityLoader } from '../../../hooks/useDiscussionAvailability'
import { AskDrawerHost } from '../discussion/AskDrawerHost'
import { RenameMechanicHost } from '../mechanics/RenameMechanicHost'
import { COMPARISON_LABELS } from '../compare/comparisonLabels'
import { ReplyComparisonHost } from '../compare/ReplyComparisonHost'
import { useReplyComparisonStore } from '../../../store/replyComparisonStore'
import { VERSIONS_LABELS } from '../versions/versionsLabels'
import { useVersionsDrawerStore } from '../../../store/versionsDrawerStore'
import { useAskStore } from '../../../store/askStore'
import { sceneAskScreen } from '../../../utils/askScreens'
import { DISCUSSION_LABELS } from '../discussion/discussionLabels'
import { openDiscussion, useDiscussionAccess } from '../discussion/discussionAccess'
import { readNodes, resolveScriptPath, scriptNodeTitle, shortestScriptPaths } from '../../../utils/scriptPath'
import { parseTestNodeId } from '../../../utils/testNodeSync'
import { SCENE_BINDER_QUERY_KEY } from './sceneBinderQuery'
import { useBinderRefreshAfterSave } from './useBinderRefreshAfterSave'
import { useNewScene, useNewSceneStore } from '../../../hooks/useNewScene'
import { useSceneReadOnly } from '../../../hooks/useSceneReadOnly'
import { useSceneAmbiance } from '../../../hooks/useSceneAmbiance'
import type { SceneResume } from '../../../utils/sceneResume'
import { setPendingValidationFocus } from '../../../utils/pendingValidationFocus'
import {
  AVAILABLE_SCENE_VIEWS,
  buildSceneHref,
  isSameScene,
  readSceneLocation,
  sceneIdFromFilename,
  type SceneView,
} from './sceneRoute'
import { focusIsInTextEntry } from '../../../utils/keyboardTargets'
import { whenIdle } from '../../../utils/whenIdle'
import { useSceneStatusPopoverStore } from '../../../store/sceneStatusPopoverStore'

export { SCENE_BINDER_QUERY_KEY }

export const MISSING_SCENE_MESSAGE = 'Cette scène est introuvable ou a été supprimée.'

/** Une touche de vue ne tire que vers une vue qui existe, et jamais depuis un champ. */
function viewShortcutEnabled(view: SceneView): boolean {
  return AVAILABLE_SCENE_VIEWS.has(view) && !focusIsInField()
}

/**
 * L (lentille, story 20.9 lot B) ne part ni d'un champ, ni d'un popover, d'un menu ou d'une liste
 * ouverts : dans ceux-là, la lettre appartient à ce qui a le focus.
 */
function lensShortcutAllowed(): boolean {
  if (focusIsInField()) return false
  if (useGraphViewStore.getState().mechanicsPopover) return false
  const el = document.activeElement as HTMLElement | null
  if (!el || el === document.body) return true
  if (el.getAttribute('aria-expanded') === 'true') return false
  return el.closest('[role="dialog"], [role="menu"], [role="listbox"], [role="combobox"]') === null
}

/** Une touche de vue ne tire jamais depuis un champ de saisie. */
const focusIsInField = focusIsInTextEntry

/**
 * Script → Graphe : la dernière réplique du chemin lu est sélectionnée et centrée. Graphe →
 * Script : le Script défile jusqu'à la carte sélectionnée (une barre de test vaut sa réplique).
 * Si elle est déjà sur le chemin lu, ce chemin reste (décision de l'auteur, 20.7 lot B) ; sinon
 * le plus court chemin depuis l'ouverture le remplace. Carte jamais atteinte : rien ne change.
 * Jouer → Script : le Script défile jusqu'à la réplique où la partie attend.
 */
function syncScriptPath(sceneId: string, from: SceneView, to: SceneView): void {
  const graph = useGraphStore.getState()
  if (!graph.documentId || normalizeDialogueFilenameKey(graph.documentId) !== normalizeDialogueFilenameKey(sceneId)) {
    return
  }
  const documentNodes = (graph.document as { nodes?: unknown } | null)?.nodes
  // Jouer recopie la partie dans le chemin du Script : même règle vers le Graphe, mais la carte
  // visée est la réplique où la partie attend un choix, pas la fin du chemin prolongé par défaut.
  if ((from === 'script' || from === 'jouer') && to === 'graphe') {
    const playing = from === 'jouer' ? playingAt(sceneId) : null
    if (playing && graph.nodes.some((node) => node.id === playing)) {
      graph.jumpToNode(playing)
      return
    }
    const saved = readScriptPath(sceneId)
    const reading = resolveScriptPath(documentNodes, saved)
    const waiting = from === 'jouer' ? reading.blocks.find((block) => block.stepIndex === (saved?.length ?? 0)) : undefined
    const target = waiting ?? reading.blocks[reading.blocks.length - 1]
    if (target) graph.jumpToNode(target.node.id)
    return
  }
  // Jouer → Script : le Script défile jusqu'à la réplique où la partie attend (une réplique
  // linéaire comprise), sinon jusqu'à la dernière du chemin lu.
  if (from === 'jouer' && to === 'script') {
    const saved = readScriptPath(sceneId)
    const reading = resolveScriptPath(documentNodes, saved)
    const playing = playingAt(sceneId)
    const target =
      reading.blocks.find((block) => block.node.id === playing) ??
      reading.blocks.find((block) => block.stepIndex === (saved?.length ?? 0)) ??
      reading.blocks[reading.blocks.length - 1]
    if (target) useScriptPathStore.getState().requestScrollTo(sceneId, target.node.id)
    return
  }
  if (from === 'graphe' && to === 'script') {
    const selected = graph.selectedNodeId
    if (!selected) return
    const nodeId = parseTestNodeId(selected, graph.nodes)?.dialogueNodeId ?? selected
    readInScript(sceneId, documentNodes, nodeId)
  }
}

/**
 * Le Script lit jusqu'à la réplique : par le chemin gardé s'il y passe, sinon par le plus court.
 * Faux si elle n'est jamais atteinte : rien ne change.
 */
function readInScript(sceneId: string, documentNodes: unknown, nodeId: string): boolean {
  const paths = useScriptPathStore.getState()
  const reading = resolveScriptPath(documentNodes, readScriptPath(sceneId))
  if (!reading.blocks.some((block) => block.node.id === nodeId)) {
    const steps = shortestScriptPaths(documentNodes).get(nodeId)
    if (!steps) return false
    paths.setPath(sceneId, steps)
  }
  paths.requestScrollTo(sceneId, nodeId)
  return true
}

/**
 * Réplique de « Pourquoi cette réplique ? » et de « Comparer avec… » dans la palette : la carte sélectionnée, sinon la
 * dernière réplique lue du Script.
 */
function useWhyPaletteTarget(sceneId: string | null): { nodeId: string; title: string; label: string } | null {
  const steps = useScriptPath(sceneId)
  const documentNodes = useGraphStore((s) => (s.document as { nodes?: unknown } | null)?.nodes)
  const selected = useGraphStore((s) => {
    const id = s.selectedNodeId
    if (!id) return null
    return parseTestNodeId(id, s.nodes)?.dialogueNodeId ?? id
  })
  return useMemo(() => {
    if (!sceneId) return null
    const byId = new Map(readNodes(documentNodes).map((node) => [node.id, node]))
    const titleOf = (nodeId: string) => {
      const node = byId.get(nodeId)
      return node ? scriptNodeTitle(node) : nodeId
    }
    const target = (nodeId: string, state: string) => {
      const title = titleOf(nodeId)
      return { nodeId, title, label: `${title}, ${state}` }
    }
    if (selected && byId.has(selected)) return target(selected, 'réplique sélectionnée')
    const blocks = resolveScriptPath(documentNodes, steps).blocks
    const last = blocks[blocks.length - 1]
    return last ? target(last.node.id, 'dernière réplique lue') : null
  }, [sceneId, documentNodes, selected, steps])
}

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

  const scenesQuery = useQuery({
    queryKey: SCENE_BINDER_QUERY_KEY,
    queryFn: () => unityDialoguesAPI.listUnityDialogues(),
  })
  const scenes = scenesQuery.data?.dialogues ?? null
  const currentEntry = useMemo(
    () => (scenes && sceneId ? scenes.find((s) => isSameScene(s.filename, sceneId)) : undefined),
    [scenes, sceneId],
  )
  // Une scène absente du classeur ne s'ouvre pas : rien n'est chargé, donc rien d'enregistré.
  // Classeur illisible : on laisse le graphe tenter le chargement, il dit lui-même l'échec.
  const canOpenScene = Boolean(sceneId) && (Boolean(currentEntry) || scenesQuery.isError)
  const sceneMissing = Boolean(sceneId) && !canOpenScene && !scenesQuery.isLoading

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

  const selectView = useCallback(
    (nextView: SceneView) => {
      // Revue en série : un mode posé sur la vue ; toute demande de vue, même l'actuelle, la referme.
      if (useSceneLotStore.getState().reviewOpen) useSceneLotStore.getState().closeReview()
      if (!AVAILABLE_SCENE_VIEWS.has(nextView) || nextView === view) return
      const next = new URLSearchParams(searchParams)
      next.set('vue', nextView)
      setSearchParams(next)
    },
    [searchParams, setSearchParams, view],
  )

  // Changement de vue explicite (barre, ALT, palette) : Script et Graphe suivent le même chemin.
  // « Aller à » (palette, PROBLÈMES, CTRL+CLIC) passe par `selectView` seul et garde sa cible.
  const switchView = useCallback(
    (nextView: SceneView) => {
      if (sceneId && AVAILABLE_SCENE_VIEWS.has(nextView) && nextView !== view) syncScriptPath(sceneId, view, nextView)
      selectView(nextView)
    },
    [sceneId, view, selectView],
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

  // Même règle que la pastille de compte : sans session écrivain, pas de réglages.
  const isGuest = useAuthStore((s) => !(s.isAuthenticated && s.user && s.user.role !== 'guest'))
  // Story 20.27 : les réglages sont un écran, plus une modale par-dessus la scène.
  const { openSettings } = useOpenSettings()
  // Lu par le raccourci L, déclaré avant que la scène ne soit résolue plus bas.
  const sceneOpenRef = useRef(false)
  // Lu par CTRL+MAJ+↵, déclaré avant que le droit au tiroir ne soit résolu plus bas.
  const lotAllowedRef = useRef(false)
  // En revue, le tiroir l'emporte et la revue se ferme (`openDrawer`) ; la vue reste celle de l'adresse.
  const toggleLot = useCallback(() => {
    if (!useSceneLotStore.getState().drawerOpen) {
      setContextOpen(false)
      useDiscussionStore.getState().close()
      useAskStore.getState().close()
      useVersionsDrawerStore.getState().close()
    }
    useSceneLotStore.getState().toggleDrawer()
  }, [])
  const paletteOpen = useCommandPaletteStore((s) => s.isOpen)
  useEffect(() => {
    if (paletteOpen) closeDrawer()
  }, [paletteOpen, closeDrawer])

  useKeyboardShortcuts(
    [
      {
        key: 'ctrl+k',
        // Une sélection de texte reste intacte : sa réécriture arrive avec 20.13.
        handler: openScenePaletteUnlessSelection,
        description: 'Ouvrir la palette de commandes',
      },
      {
        key: 'ctrl+,',
        handler: openSettings,
        description: 'Ouvrir les réglages',
        enabled: !isGuest,
      },
      {
        key: 'alt+1',
        handler: () => switchView('script'),
        description: 'Vue Script de la scène',
        enabled: () => viewShortcutEnabled('script'),
      },
      {
        key: 'alt+2',
        handler: () => switchView('graphe'),
        description: 'Vue Graphe de la scène',
        enabled: () => viewShortcutEnabled('graphe'),
      },
      {
        key: 'alt+3',
        handler: () => switchView('jouer'),
        description: 'Vue Jouer de la scène',
        enabled: () => viewShortcutEnabled('jouer'),
      },
      {
        key: 'l',
        handler: (event) => {
          if (!event.repeat) useGraphViewStore.getState().toggleSceneLens()
        },
        description: 'Lentille Technique (vue Graphe)',
        enabled: () => view === 'graphe' && sceneOpenRef.current && lensShortcutAllowed(),
      },
      {
        key: 'ctrl+shift+enter',
        handler: toggleLot,
        description: 'Générer en lot : ouvrir le tiroir Lot',
        enabled: () => lotAllowedRef.current,
      },
      {
        // Story 20.14 : l'aide des raccourcis, hors d'un champ (le « ? » y reste un caractère).
        key: '?',
        handler: (event) => {
          if (event.repeat) return
          setContextOpen(false)
          useSceneLotStore.getState().closeDrawer()
          useVersionsDrawerStore.getState().close()
          useSceneStatusPopoverStore.getState().toggle('shortcuts')
        },
        description: 'Afficher les raccourcis',
        enabled: () => sceneOpenRef.current && lensShortcutAllowed(),
        preventDefault: true,
      },
      {
        // Inscrit pour l'aide « ? RACCOURCIS » seulement : `useSceneFocus` le sert, lui, sur la
        // touche physique et depuis un champ, ce que le registre ne fait pas.
        key: 'ctrl+\\',
        handler: () => {},
        description: 'Mode Focus : classeur, fiche et fil masqués',
        enabled: false,
      },
    ],
    [openSettings, isGuest, switchView, view, toggleLot],
  )

  const [viewBarSlot, setViewBarSlot] = useState<HTMLDivElement | null>(null)
  const [exportBannerSlot, setExportBannerSlot] = useState<HTMLDivElement | null>(null)
  const showGraphView = useCallback(() => selectView('graphe'), [selectView])

  // Aller à une réplique hors Graphe (palette, PROBLÈMES) montre le graphe : le canvas masqué
  // garde la demande de centrage et la sert une fois affiché.
  const revealGraphRequests = useGraphViewStore((s) => s.revealGraphRequests)
  const servedRevealRequests = useRef(revealGraphRequests)
  useEffect(() => {
    if (revealGraphRequests === servedRevealRequests.current) return
    servedRevealRequests.current = revealGraphRequests
    selectView('graphe')
  }, [revealGraphRequests, selectView])
  // P, « Jouer » de la barre du graphe et « Preview scénario » de Qualités ▾ ouvrent la vue Jouer.
  const playViewRequests = useGraphViewStore((s) => s.playViewRequests)
  const servedPlayRequests = useRef(playViewRequests)
  useEffect(() => {
    if (playViewRequests === servedPlayRequests.current) return
    servedPlayRequests.current = playViewRequests
    switchView('jouer')
  }, [playViewRequests, switchView])
  // Relecture : « réécrire » / « corriger » sans champ dans le graphe reviennent au Script.
  const scriptViewRequests = useGraphViewStore((s) => s.scriptViewRequests)
  const servedScriptRequests = useRef(scriptViewRequests)
  useEffect(() => {
    if (scriptViewRequests === servedScriptRequests.current) return
    servedScriptRequests.current = scriptViewRequests
    switchView('script')
  }, [scriptViewRequests, switchView])
  // CTRL+CLIC du Script ; réplique absente : la vue Graphe seule.
  const openInGraph = useCallback(
    (nodeId: string) => {
      selectView('graphe')
      useGraphStore.getState().jumpToNode(nodeId)
    },
    [selectView],
  )
  // G de la vue Jouer : le graphe sur la réplique courante.
  const openPlayedInGraph = useCallback(
    (nodeId: string | null) => {
      if (nodeId) openInGraph(nodeId)
      else selectView('graphe')
    },
    [openInGraph, selectView],
  )
  // Vue Jouer : le Script sur une réplique jouée, la suite à écrire ou une réponse vide.
  const openInScript = useCallback(
    (nodeId: string | null) => {
      selectView('script')
      if (sceneId && nodeId) useScriptPathStore.getState().requestScrollTo(sceneId, nodeId)
    },
    [selectView, sceneId],
  )
  // « aller à » de la comparaison : la réplique dans le Graphe s'il est ouvert, sinon dans le Script ;
  // jamais atteinte depuis l'ouverture, seul le Graphe la montre.
  const goToReply = useCallback(
    (nodeId: string) => {
      const documentNodes = (useGraphStore.getState().document as { nodes?: unknown } | null)?.nodes
      if (view !== 'graphe' && sceneId && readInScript(sceneId, documentNodes, nodeId)) selectView('script')
      else openInGraph(nodeId)
    },
    [view, sceneId, selectView, openInGraph],
  )
  const [crumbSlot, setCrumbSlot] = useState<HTMLDivElement | null>(null)
  const [toolsSlot, setToolsSlot] = useState<HTMLDivElement | null>(null)

  const toggleFocus = sceneFocus.toggle
  const binderButtonRef = useRef<HTMLButtonElement>(null)
  const contextButtonRef = useRef<HTMLButtonElement>(null)
  const lotButtonRef = useRef<HTMLButtonElement>(null)
  const sceneReadOnly = useSceneReadOnly()
  const envelopeRef = useRef<HTMLDivElement>(null)
  const [contextOpen, setContextOpen] = useState(false)
  const toggleContext = useCallback(() => {
    useSceneLotStore.getState().closeDrawer()
    useDiscussionStore.getState().close()
    useAskStore.getState().close()
    useVersionsDrawerStore.getState().close()
    setContextOpen((open) => !open)
  }, [])
  const closeContext = useCallback(() => setContextOpen(false), [])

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
      : currentEntry
        ? getDialogueDisplayTitle(currentEntry)
        : sceneId

  // Invité, lecture seule, scène absente ou fenêtre étroite : pas de tiroir.
  const contextDrawerAllowed = !sceneReadOnly && !layout.compact && canOpenScene && storeHoldsScene
  // « Demander » (20.22) l'emporte dans le même rendu : le tiroir qui part ne retire pas son `inert`.
  const askOpen = useAskStore((s) => s.isOpen)
  // Versions (20.17) aussi : son ouvreur est un store, il ne peut pas fermer cet état local.
  const sceneVersionsOpen = useVersionsDrawerStore((s) => s.scene)
  const versionsOpen = useVersionsDrawerStore((s) => s.nodeId !== null || s.scene)
  const contextDrawerShown = contextOpen && contextDrawerAllowed && !askOpen && !versionsOpen
  // Fermé pour de bon dès qu'il ne peut plus s'afficher : il ne revient pas seul plus tard.
  useEffect(() => {
    if (!contextDrawerAllowed) setContextOpen(false)
  }, [contextDrawerAllowed])
  useEffect(() => {
    setContextOpen(false)
    useSceneLotStore.getState().closeDrawer()
    useSceneLotStore.getState().closeReview()
    useDiscussionStore.getState().close()
    useVersionsDrawerStore.getState().close()
    useReplyComparisonStore.getState().close()
  }, [sceneId])

  const lotDrawerAllowed = contextDrawerAllowed && !isGuest
  lotAllowedRef.current = lotDrawerAllowed
  const lotDrawerOpen = useSceneLotStore((s) => s.drawerOpen)
  const lotDrawerShown = lotDrawerOpen && lotDrawerAllowed
  useEffect(() => {
    if (!lotDrawerAllowed) useSceneLotStore.getState().closeDrawer()
  }, [lotDrawerAllowed])
  const closeLot = useCallback(() => useSceneLotStore.getState().closeDrawer(), [])

  // Discussion (story 20.21) : ouverte aussi pour un invité ou un lecteur, qui n'y voient que le verrou.
  const discussionAllowed = !layout.compact && canOpenScene && storeHoldsScene
  const discussionAccess = useDiscussionAccess()
  useEffect(() => {
    useDiscussionStore.getState().setDrawerAllowed(discussionAllowed)
  }, [discussionAllowed])
  useEffect(() => () => useDiscussionStore.getState().setDrawerAllowed(false), [])
  useDiscussionAvailabilityLoader(discussionAllowed && discussionAccess === 'writer')
  const discussionOpen = useDiscussionStore((s) => s.nodeId !== null)
  const discussionShown = discussionOpen && discussionAllowed
  const closeDiscussion = useCallback(() => useDiscussionStore.getState().close(), [])
  // Un seul tiroir à la fois : chaque ouvreur ferme les autres dans le même rendu (sinon le tiroir
  // qui part retire l'`inert` posé pour le nouveau) ; ces effets ne rattrapent que les autres voies.
  useEffect(() => {
    if (!discussionOpen) return
    setContextOpen(false)
    useSceneLotStore.getState().closeDrawer()
  }, [discussionOpen])
  useEffect(() => {
    if (contextOpen) useDiscussionStore.getState().close()
  }, [contextOpen])
  useEffect(() => {
    if (lotDrawerOpen) useDiscussionStore.getState().close()
  }, [lotDrawerOpen])
  useEffect(() => {
    if (askOpen) setContextOpen(false)
  }, [askOpen])
  useEffect(() => {
    if (contextOpen || lotDrawerOpen || discussionOpen) useAskStore.getState().close()
  }, [contextOpen, lotDrawerOpen, discussionOpen])

  // Versions (story 20.17) : mêmes droits que la Discussion (invité et lecteur lisent).
  const versionsAllowed = discussionAllowed
  useEffect(() => {
    useVersionsDrawerStore.getState().setDrawerAllowed(versionsAllowed)
  }, [versionsAllowed])
  useEffect(() => () => useVersionsDrawerStore.getState().setDrawerAllowed(false), [])
  const versionsShown = versionsOpen && versionsAllowed
  // Comparer deux répliques (story 12.2) : lire suffit, mêmes droits.
  const comparisonAllowed = discussionAllowed
  const closeVersions = useCallback(() => useVersionsDrawerStore.getState().close(), [])
  useEffect(() => {
    if (versionsOpen) setContextOpen(false)
  }, [versionsOpen])
  useEffect(() => {
    if (contextOpen || lotDrawerOpen || discussionOpen || askOpen) useVersionsDrawerStore.getState().close()
  }, [contextOpen, lotDrawerOpen, discussionOpen, askOpen])

  // Revue en série (20.12 lot C) : mêmes droits que le tiroir (ni invité, ni lecture seule, ni téléphone).
  const reviewOpen = useSceneLotStore((s) => s.reviewOpen)
  const reviewShown = reviewOpen && lotDrawerAllowed && storeHoldsScene
  useSceneFocusKeys(canOpenScene && !reviewShown && !layout.compact)
  useEffect(() => {
    if (!lotDrawerAllowed) useSceneLotStore.getState().closeReview()
  }, [lotDrawerAllowed])
  useEffect(() => {
    if (reviewOpen) setContextOpen(false)
  }, [reviewOpen])
  // Déjà refermée par une vue choisie entre-temps : cette vue reste.
  const closeReview = useCallback(() => {
    if (!useSceneLotStore.getState().reviewOpen) return
    selectView('script')
  }, [selectView])
  const openReview = useCallback(() => useSceneLotStore.getState().openReview(), [])
  const reviewPending = useLotPendingCount(useOpenSceneLot())
  const openLot = useCallback(() => {
    setContextOpen(false)
    useDiscussionStore.getState().close()
    useAskStore.getState().close()
    useVersionsDrawerStore.getState().close()
    useSceneLotStore.getState().openDrawer()
  }, [])

  const replyCount = typeof currentEntry?.reply_count === 'number' ? currentEntry.reply_count : null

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

  const sceneOpen = canOpenScene && storeHoldsScene
  sceneOpenRef.current = sceneOpen
  // Adresse d'une scène : ses morceaux partent sans attendre la liste. Accueil : une fois affiché, au repos.
  const homeReady = !sceneId && !scenesQuery.isLoading
  useEffect(() => {
    if (sceneId) void preloadScene()
    else if (homeReady) return whenIdle(() => void preloadScene())
  }, [sceneId, homeReady])
  useEffect(() => {
    if (sceneOpen) return whenIdle(() => void preloadSceneExtras())
  }, [sceneOpen])
  useLotAnchor(sceneId, view, sceneOpen && lotDrawerAllowed)
  const sceneLens = useGraphViewStore((s) => s.sceneLens)
  const whyTarget = useWhyPaletteTarget(sceneOpen ? sceneId : null)
  const whyAvailable = useDiscussionStore((s) =>
    whyTarget === null
      ? false
      : discussionAccess !== 'writer' || (Boolean(s.generated?.has(whyTarget.nodeId)) && !s.lost.has(whyTarget.nodeId)),
  )
  const paletteCommands = useMemo<PaletteCommand[]>(
    () =>
      sceneOpen
        ? [
            { id: 'scene.view-script', label: 'Vue Script', shortcut: 'alt+1', run: () => switchView('script') },
            { id: 'scene.view-graph', label: 'Vue Graphe', shortcut: 'alt+2', run: () => switchView('graphe') },
            { id: 'scene.view-play', label: 'Vue Jouer', shortcut: 'alt+3', run: () => switchView('jouer') },
            ...(view === 'script'
              ? [
                  {
                    id: 'scene.next-slot',
                    label: 'Suite vide suivante',
                    shortcut: 'tab',
                    run: () => useScriptPathStore.getState().requestNextSlot(),
                  },
                ]
              : []),
            ...(view === 'graphe'
              ? [
                  {
                    id: 'scene.lens-technical',
                    // La commande bascule : son libellé dit la lentille où elle mène.
                    label: sceneLens === 'technique' ? 'Lentille Texte' : 'Lentille Technique',
                    shortcut: 'l',
                    run: () => useGraphViewStore.getState().toggleSceneLens(),
                  },
                ]
              : []),
            ...(discussionAllowed && whyTarget && whyAvailable
              ? [
                  {
                    id: 'scene.why',
                    label: `${DISCUSSION_LABELS.paletteCommand} — ${whyTarget.label}`,
                    run: () => {
                      // Fermés dans le même rendu : le tiroir qui part ne doit pas emporter l'`inert` du nouveau.
                      setContextOpen(false)
                      useSceneLotStore.getState().closeDrawer()
                      openDiscussion(whyTarget.nodeId, discussionAccess)
                    },
                  },
                ]
              : []),
            ...(versionsAllowed && whyTarget
              ? [
                  {
                    id: 'scene.versions',
                    label: `${VERSIONS_LABELS.paletteCommand} — ${whyTarget.label}`,
                    run: () => {
                      setContextOpen(false)
                      useVersionsDrawerStore.getState().open(whyTarget.nodeId)
                    },
                  },
                ]
              : []),
            ...(comparisonAllowed && whyTarget
              ? [
                  {
                    id: 'scene.compare',
                    label: `${COMPARISON_LABELS.compareWith} — ${whyTarget.title}`,
                    run: () => useReplyComparisonStore.getState().openPicker(whyTarget.nodeId),
                  },
                ]
              : []),
            { id: 'scene.focus', label: 'Mode focus', shortcut: 'ctrl+\\', run: toggleFocus },
          ]
        : [],
    [sceneOpen, switchView, toggleFocus, view, sceneLens, discussionAllowed, whyTarget, whyAvailable, discussionAccess, versionsAllowed, comparisonAllowed],
  )
  const createNewScene = newScene.createNewScene
  const paletteTrailingCommands = useMemo<PaletteCommand[]>(() => {
    const list: PaletteCommand[] = []
    if (newScene.canCreate) {
      list.push({ id: 'scene.new', label: 'Nouvelle scène', shortcut: 'alt+n', run: () => void createNewScene() })
    }
    if (!isGuest) list.push({ id: 'scene.settings', label: 'Réglages', shortcut: 'ctrl+,', run: openSettings })
    if (contextDrawerAllowed) list.push({ id: 'scene.context', label: 'Contexte', run: toggleContext })
    if (lotDrawerAllowed) {
      list.push({ id: 'scene.lot', label: LOT_LABELS.entry, shortcut: 'ctrl+shift+enter', run: openLot })
      if (reviewPending > 0) list.push({ id: 'scene.lot-review', label: LOT_LABELS.reviewPalette, run: openReview })
    }
    list.push({ id: 'nav.fiches', label: 'Fiches du GDD', run: () => navigate(FICHES_PATH) })
    list.push({ id: 'nav.profiles', label: "Profils d'auteur", run: () => navigate(profilesHref()) })
    if (!isGuest) list.push({ id: 'nav.usage', label: 'Usage et coûts', run: () => navigate('/usage') })
    return list
  }, [newScene.canCreate, createNewScene, isGuest, openSettings, contextDrawerAllowed, toggleContext, lotDrawerAllowed, openLot, reviewPending, openReview, navigate])

  const binderProps = {
    scenes,
    isLoading: scenesQuery.isLoading,
    loadError: scenesQuery.isError,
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
          <SceneBinder {...binderProps} onCollapse={layout.collapseBinder} />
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
                      onOpenLot={lotDrawerAllowed ? openLot : undefined}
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
              <SceneHome
                scenes={scenes}
                isLoading={scenesQuery.isLoading}
                loadError={scenesQuery.isError}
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
        contextOpen={contextDrawerShown}
        onToggleContext={sceneReadOnly || layout.compact ? undefined : toggleContext}
        contextButtonRef={contextButtonRef}
        view={view}
        homeShown={homeShown}
        focusActive={focusActive}
        lotDrawerAllowed={lotDrawerAllowed}
        lotButtonRef={lotButtonRef}
      />
      </div>
      {contextDrawerShown && (
        <DrawerErrorBoundary onClose={closeContext}>
          <SceneContextDrawer
            onClose={closeContext}
            returnFocusRef={contextButtonRef}
            inertRootRef={envelopeRef}
          />
        </DrawerErrorBoundary>
      )}
      {lotDrawerShown && (
        <DrawerErrorBoundary onClose={closeLot}>
          <SceneLotDrawer onClose={closeLot} returnFocusRef={lotButtonRef} inertRootRef={envelopeRef} />
        </DrawerErrorBoundary>
      )}
      {discussionShown && (
        <DrawerErrorBoundary onClose={closeDiscussion}>
          <DiscussionDrawer onClose={closeDiscussion} inertRootRef={envelopeRef} />
        </DrawerErrorBoundary>
      )}
      {versionsShown && (
        <DrawerErrorBoundary onClose={closeVersions}>
          {sceneVersionsOpen ? (
            <SceneVersionsDrawer onClose={closeVersions} inertRootRef={envelopeRef} />
          ) : (
            <VersionsDrawer onClose={closeVersions} inertRootRef={envelopeRef} />
          )}
        </DrawerErrorBoundary>
      )}
      <AskDrawerHost inertRootRef={envelopeRef} />
      <RenameMechanicHost allowed={lotDrawerAllowed} />
      <ReplyComparisonHost allowed={comparisonAllowed} onGoTo={goToReply} />
      {layout.drawerOpen && (
        <SceneBinderDrawer
          onClose={layout.closeDrawer}
          returnFocusRef={binderButtonRef}
          inertRootRef={envelopeRef}
        >
          <SceneBinder
            {...binderProps}
            variant="drawer"
            onCollapse={layout.closeDrawer}
            collapseLabel="Fermer le classeur"
          />
        </SceneBinderDrawer>
      )}
      <ScenePalette
        openSceneId={sceneOpen ? sceneId : null}
        commands={paletteCommands}
        trailingCommands={paletteTrailingCommands}
        askScreen={homeShown || !sceneOpen ? 'accueil' : sceneAskScreen(view)}
      />
    </div>
  )
}
