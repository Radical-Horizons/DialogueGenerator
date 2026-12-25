import { memo, useCallback, useEffect, useRef } from 'react'
import { useReactFlow, type Node as ReactFlowNode, type Viewport } from 'reactflow'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'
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
   * Garde des ajustements automatiques (chargement, mesure des nœuds) : un ajustement différé ne
   * se joue plus si la vue a bougé depuis le dernier ajustement automatique (zoom, recentrage,
   * AJUSTER) ou si un recentrage (`focusNode`) a été servi pour ce document. Vécu en 18.6 : un
   * `pendingFitView` repassait la vue au palier « lire » et démontait le champ en pleine frappe.
   */
  const autoFitGuardRef = useRef<{ viewport: Viewport | null; focusServed: boolean }>({
    viewport: null,
    focusServed: false,
  })
  useEffect(() => {
    autoFitGuardRef.current = { viewport: null, focusServed: false }
  }, [documentId])

  /** `reference` : la vue au moment de la demande, tant qu'aucun ajustement automatique n'a eu lieu. */
  const runAutoFit = useCallback((reference: Viewport | null) => {
    const instance = instanceRef.current
    if (!instance) return
    const guard = autoFitGuardRef.current
    if (guard.focusServed) return
    const readViewport = typeof instance.getViewport === 'function' ? () => instance.getViewport() : null
    const expected = guard.viewport ?? reference
    if (readViewport && expected && !sameViewport(readViewport(), expected)) return
    // Durée 0 : la vue de référence se relève juste après, sans animation en cours.
    instance.fitView({ padding: 0.2, duration: 0 })
    if (readViewport) guard.viewport = readViewport()
  }, [])

  const currentViewport = useCallback((): Viewport | null => {
    const instance = instanceRef.current
    return instance && typeof instance.getViewport === 'function' ? instance.getViewport() : null
  }, [])

  // Un ajustement par dialogue, à la fin de son chargement ; deux images laissent à React Flow le
  // temps de mesurer les cartes. Masqué, le canvas mesure 0×0 : l'ajustement attend l'affichage.
  useEffect(() => {
    if (isGraphLoading || !documentId || hidden) return
    if (alreadyFitForDocumentIdRef.current === documentId) return
    alreadyFitForDocumentIdRef.current = documentId
    // Affiché pour une réplique demandée (CTRL+CLIC du Script) : son centrage prime.
    if (useGraphViewStore.getState().focusQueue.length > 0) return
    const documentIdToFit = documentId
    const reference = currentViewport()
    const runFitView = () => {
      if (useGraphStore.getState().documentId !== documentIdToFit) return
      runAutoFit(reference)
    }
    requestAnimationFrame(() => {
      requestAnimationFrame(runFitView)
    })
    window.setTimeout(runFitView, 150)
  }, [isGraphLoading, documentId, hidden, runAutoFit, currentViewport])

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

  const pendingFitView = useGraphViewStore((s) => s.pendingFitView)
  useEffect(() => {
    if (!pendingFitView || hidden) return
    useGraphViewStore.getState().clearFitView()
    const reference = currentViewport()
    requestAnimationFrame(() => {
      requestAnimationFrame(() => runAutoFit(reference))
    })
    const timeoutId = window.setTimeout(() => runAutoFit(reference), 120)
    return () => window.clearTimeout(timeoutId)
  }, [pendingFitView, hidden, runAutoFit, currentViewport])

  return null
})
