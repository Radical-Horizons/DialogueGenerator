import { memo, useCallback, useEffect, useRef } from 'react'
import { useReactFlow, type Node as ReactFlowNode, type Viewport } from 'reactflow'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'
import { frameOpening, frameWholeGraph } from '../../utils/frameWholeGraph'
import { openingCardId } from '../../utils/lastReply'
import { cardIdOf } from '../../utils/textCardGraph'

const sameViewport = (a: Viewport, b: Viewport) =>
  Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.zoom - b.zoom) < 0.001

/** Nœud à centrer : une barre de test vise la carte de sa réponse. */
const shownNodeId = (nodeId: string) => cardIdOf(nodeId, useGraphStore.getState().nodes)

/**
 * Cadrage de la vue : ajustement au chargement, recentrages demandés (`focusNode`, ajuster).
 * Un composant sans rendu et non un hook de `GraphCanvas` : ses abonnements ne redessinent pas le
 * canvas. `hidden` : canvas monté mais masqué (vue Script), les demandes attendent l'affichage.
 */
export const CanvasViewFraming = memo(function CanvasViewFraming({ hidden }: { hidden: boolean }) {
  const reactFlowInstance = useReactFlow()
  const instanceRef = useRef(reactFlowInstance)
  instanceRef.current = reactFlowInstance
  const { fitView, getNode } = reactFlowInstance
  const setSelectedNode = useGraphStore((s) => s.setSelectedNode)
  const setHighlightedNodes = useGraphStore((s) => s.setHighlightedNodes)
  const isGraphLoading = useGraphStore((s) => s.isLoading)
  const documentId = useGraphStore((s) => s.documentId)
  const alreadyFitForDocumentIdRef = useRef<string | null>(null)

  /**
   * Garde des ajustements automatiques (chargement, mesure des nœuds) : un ajustement ne se joue
   * plus si la vue a bougé depuis l'ouverture ou depuis le dernier ajustement automatique (zoom,
   * recentrage, AJUSTER), ni si un recentrage (`focusNode`) a été servi pour ce document. La vue
   * de référence se relève à l'ouverture, jamais au moment de la demande : la mesure des nœuds
   * arrive après le premier geste de l'auteur, et la demande prenait ce geste pour le départ.
   */
  const autoFitGuardRef = useRef<{ viewport: Viewport | null; focusServed: boolean; wholeAsked: boolean }>({
    viewport: null,
    focusServed: false,
    wholeAsked: false,
  })
  useEffect(() => {
    autoFitGuardRef.current.focusServed = false
    autoFitGuardRef.current.wholeAsked = false
  }, [documentId])
  // Avant l'initialisation, React Flow annonce une vue à l'origine et non celle du canvas.
  const { viewportInitialized } = reactFlowInstance
  useEffect(() => {
    if (viewportInitialized) autoFitGuardRef.current.viewport = instanceRef.current.getViewport()
  }, [documentId, viewportInitialized])

  const settleTimeoutRef = useRef<number | null>(null)
  const runAutoFit = useCallback((passes = 5) => {
    const guard = autoFitGuardRef.current
    const { getViewport } = instanceRef.current
    if (guard.focusServed || !guard.viewport || !sameViewport(getViewport(), guard.viewport)) return
    // La vue visée, et non `getViewport()` : même sans durée, React Flow ne l'applique qu'au tour suivant.
    const { documentId: sceneId, nodes } = useGraphStore.getState()
    const cardId = sceneId ? openingCardId(sceneId, nodes) : null
    const { canvasElement } = useGraphViewStore.getState()
    guard.viewport =
      (guard.wholeAsked
        ? frameWholeGraph(instanceRef.current, canvasElement)
        : frameOpening(instanceRef.current, canvasElement, cardId)) ?? guard.viewport
    // Le zoom posé change la hauteur des cartes, mesurée plus tard : on recadre sur leur vraie taille.
    if (passes <= 1) return
    if (settleTimeoutRef.current !== null) window.clearTimeout(settleTimeoutRef.current)
    settleTimeoutRef.current = window.setTimeout(() => runAutoFit(passes - 1), 120)
  }, [])
  useEffect(
    () => () => {
      if (settleTimeoutRef.current !== null) window.clearTimeout(settleTimeoutRef.current)
    },
    [documentId],
  )

  // Un ajustement par dialogue, à la fin de son chargement ; deux images laissent à React Flow le
  // temps de mesurer les cartes. Masqué, le canvas mesure 0×0 : l'ajustement attend l'affichage.
  useEffect(() => {
    if (isGraphLoading || !documentId || hidden) return
    if (alreadyFitForDocumentIdRef.current === documentId) return
    alreadyFitForDocumentIdRef.current = documentId
    // Affiché pour une réplique demandée (CTRL+CLIC du Script) : son centrage prime.
    if (useGraphViewStore.getState().focusQueue.length > 0) return
    const documentIdToFit = documentId
    const runFitView = () => {
      if (useGraphStore.getState().documentId !== documentIdToFit) return
      runAutoFit()
    }
    requestAnimationFrame(() => {
      requestAnimationFrame(runFitView)
    })
    window.setTimeout(runFitView, 150)
  }, [isGraphLoading, documentId, hidden, runAutoFit])

  const focusHeadId = useGraphViewStore((s) => s.focusQueue[0] ?? null)
  const fitViewTimeoutRef = useRef<number | null>(null)
  useEffect(() => {
    // Masqué, le canvas mesure 0×0 : la demande attend son affichage.
    if (!focusHeadId || hidden) return
    useGraphViewStore.getState().dequeueFocus()
    // Seul un focus suivant annule le recentrage en attente. Pas de nettoyage d'effet :
    // `dequeueFocus` fait passer `focusHeadId` à null, et ce re-rendu annulait le
    // minuteur avant son échéance — sélection sans recentrage.
    if (fitViewTimeoutRef.current !== null) {
      window.clearTimeout(fitViewTimeoutRef.current)
      fitViewTimeoutRef.current = null
    }
    const node = getNode(shownNodeId(focusHeadId))
    if (node) {
      autoFitGuardRef.current.focusServed = true
      setHighlightedNodes([node.id])
      setSelectedNode(node.id)
      fitViewTimeoutRef.current = window.setTimeout(() => {
        fitViewTimeoutRef.current = null
        fitView({ nodes: [node], duration: 300, padding: 0.3 })
      }, 100)
    }
  }, [focusHeadId, hidden, getNode, fitView, setSelectedNode, setHighlightedNodes])
  useEffect(
    () => () => {
      if (fitViewTimeoutRef.current !== null) window.clearTimeout(fitViewTimeoutRef.current)
    },
    []
  )

  const pendingFitViewNodeIds = useGraphViewStore((s) => s.pendingFitViewNodeIds)
  useEffect(() => {
    if (!pendingFitViewNodeIds || pendingFitViewNodeIds.length === 0) return
    useGraphViewStore.getState().clearFitViewNodeIdsRequest()
    const nodeObjects = pendingFitViewNodeIds
      .map((id) => getNode(shownNodeId(id)))
      .filter((n): n is ReactFlowNode => n != null)
    if (nodeObjects.length > 0) {
      fitView({ nodes: nodeObjects, padding: 0.2, duration: 300 })
    }
  }, [pendingFitViewNodeIds, getNode, fitView])

  const pendingWholeGraph = useGraphViewStore((s) => s.pendingWholeGraph)
  useEffect(() => {
    if (!pendingWholeGraph || hidden) return
    useGraphViewStore.getState().clearWholeGraphRequest()
    // L'animation n'a pas encore bougé la vue, ou rien n'est mesuré : l'ouverture en cours suit la demande.
    autoFitGuardRef.current.wholeAsked = true
    frameWholeGraph(instanceRef.current, useGraphViewStore.getState().canvasElement, 200)
  }, [pendingWholeGraph, hidden])

  const pendingFitView = useGraphViewStore((s) => s.pendingFitView)
  useEffect(() => {
    if (!pendingFitView || hidden) return
    useGraphViewStore.getState().clearFitView()
    requestAnimationFrame(() => {
      requestAnimationFrame(() => runAutoFit())
    })
    const timeoutId = window.setTimeout(runAutoFit, 120)
    return () => window.clearTimeout(timeoutId)
  }, [pendingFitView, hidden, runAutoFit])

  return null
})
