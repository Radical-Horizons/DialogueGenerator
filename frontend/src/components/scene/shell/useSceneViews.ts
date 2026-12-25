/**
 * Vues d'une scène (Script, Graphe, Jouer) : l'adresse porte la vue. Changer de vue (barre, ALT+1/2/3,
 * palette) garde le même chemin — la dernière réplique lue est sélectionnée dans le graphe, la carte
 * sélectionnée devient le chemin (story 20.7, lot B) ; la partie recopie le sien dans le Script
 * (story 20.24).
 */
import { useCallback, useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { playingAt } from '../../../store/playStore'
import { useSceneLotStore } from '../../../store/sceneLotStore'
import { readScriptPath, useScriptPathStore } from '../../../store/scriptPathStore'
import { normalizeDialogueFilenameKey } from '../../../utils/formatDialogueTitle'
import { resolveScriptPath, shortestScriptPaths } from '../../../utils/scriptPath'
import { parseTestNodeId } from '../../../utils/testNodeSync'
import { AVAILABLE_SCENE_VIEWS, readSceneLocation, type SceneView } from '../../../utils/sceneRoute'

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

export function useSceneViews() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { sceneId, view } = readSceneLocation(searchParams)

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

  return { selectView, switchView, showGraphView, openInGraph, openPlayedInGraph, openInScript, goToReply }
}
