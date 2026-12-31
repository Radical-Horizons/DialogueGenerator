import { useMemo, useRef } from 'react'
import { useShallow } from 'zustand/react/shallow'
import type { Edge, Node as ReactFlowNode } from 'reactflow'
import type { TextCardGraph } from '../../hooks/useTextCardGraph'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'
import { theme } from '../../theme'
import { redesignState } from '../../theme/redesignTokens'
import { canvasEdgeStroke, type TestOutcomeHandle } from '../../utils/graphEdgeBuilders'
import { getValidationHighlightKind } from '../../utils/graphStructuralValidation'
import { reuseUnchanged, type ReuseCache } from '../../utils/reuseUnchanged'
import { isTestBarId } from '../../utils/syncDocLayout'
import { absentOutcomeTargets, cardIdOf } from '../../utils/textCardGraph'
import { TEXT_CARD_DRAG_HANDLE_CLASS, TEXT_CARD_NODE_CLASS } from '../../utils/textCardLayout'
import { findUnreachedGroups, unreachedFrameNodes } from '../../utils/unreachedGroups'

/**
 * Nœuds donnés à React Flow : les cartes visibles, habillées de leur sélection, de leurs problèmes
 * et de la position du glisser en cours, plus les cadres « JAMAIS ATTEINTES » du palier « situer ».
 */
export function useCanvasCards(
  cardGraph: TextCardGraph,
  visibleNodes: ReactFlowNode[],
  visibleEdges: Edge[],
  documentNodes: unknown
): ReactFlowNode[] {
  const { selectedNodeIds, validationErrors, highlightedNodeIds, highlightedCycleNodes } = useGraphStore(
    useShallow((s) => ({
      selectedNodeIds: s.selectedNodeIds,
      validationErrors: s.validationErrors,
      highlightedNodeIds: s.highlightedNodeIds,
      highlightedCycleNodes: s.highlightedCycleNodes,
    }))
  )
  const zoomTier = useGraphViewStore((s) => s.zoomTier)

  const incomingEdgeColorByTarget = useMemo(() => {
    const byTarget = new Map<string, string>()
    const edgesByTarget = new Map<string, typeof visibleEdges>()
    for (const edge of visibleEdges) {
      const list = edgesByTarget.get(edge.target) ?? []
      list.push(edge)
      edgesByTarget.set(edge.target, list)
    }
    for (const [targetId, targetEdges] of edgesByTarget.entries()) {
      const preferred = [...targetEdges].sort((a, b) => a.id.localeCompare(b.id))[0]
      // Couleur au repos, hors sélection : le handle d'un enfant ne s'allume pas quand son parent est sélectionné.
      byTarget.set(targetId, canvasEdgeStroke(preferred, null))
    }
    return byTarget
  }, [visibleEdges])

  // Le problème d'une barre de test se lit sur la carte de sa réponse.
  const shownErrors = useMemo(() => {
    if (!validationErrors.some((err) => err.node_id && isTestBarId(err.node_id))) return validationErrors
    // Lus à la validation, pas suivis : une dépendance aux nœuds referait toutes les cartes à chaque frappe.
    const { nodes: validatedNodes } = useGraphStore.getState()
    return validationErrors.map((err) =>
      err.node_id ? { ...err, node_id: cardIdOf(err.node_id, validatedNodes) } : err
    )
  }, [validationErrors])

  const enrichedCacheRef = useRef<ReuseCache<ReactFlowNode, ReactFlowNode>>(new WeakMap())
  const nodes = useMemo(() => {
    const enrich = (node: ReactFlowNode) => {
      const nodeErrors = shownErrors.filter((err) => err.node_id === node.id)
      const errors = nodeErrors.filter((err) => err.severity === 'error')
      // « Sans titre » se lit déjà dans l'en-tête : pas de ▲ de plus sur chaque carte.
      const warnings = nodeErrors.filter(
        (err) => err.severity === 'warning' && err.type !== 'missing_display_name'
      )
      const highlightKind = getValidationHighlightKind(nodeErrors.map((e) => e.type))
      const hasStructuralHighlight = highlightKind === 'structural'
      const hasContentCompletenessHighlight = highlightKind === 'content'
      const hasLoreHighlight = highlightKind === 'lore'
      const isHighlighted = highlightedNodeIds.includes(node.id)
      const isInCycle = highlightedCycleNodes.includes(node.id)
      const cycleOverlay =
        isInCycle &&
        !hasStructuralHighlight &&
        !hasContentCompletenessHighlight &&
        !hasLoreHighlight
      return {
        ...node,
        selected: selectedNodeIds.includes(node.id),
        style: {
          ...node.style,
          ...(cycleOverlay && {
            border: `3px solid ${redesignState.cycleBorder}`,
            backgroundColor: redesignState.cycleTint,
          }),
          ...(hasStructuralHighlight && {
            border: `2px solid ${theme.state.error.border}`,
            boxShadow: `0 0 0 1px ${theme.state.error.border}`,
          }),
          ...(hasContentCompletenessHighlight && {
            border: `2px solid ${theme.state.warning.border}`,
            boxShadow: `0 0 0 1px ${theme.state.warning.border}`,
          }),
          ...(hasLoreHighlight && {
            border: `2px solid ${theme.state.lore.border}`,
            boxShadow: `0 0 0 1px ${theme.state.lore.border}`,
          }),
        },
        data: {
          ...node.data,
          validationErrors: errors,
          validationWarnings: warnings,
          isHighlighted,
          incomingEdgeColor: incomingEdgeColorByTarget.get(node.id),
        },
      }
    }
    // Seul l'en-tête d'une carte la glisse : un glisser dans le texte ou les réponses ne la
    // déplace pas (et ne fait pas défiler le canvas, React Flow posant `nopan` sur le nœud).
    const enrichCard = (
      node: ReactFlowNode,
      incomingOutcomes: TestOutcomeHandle[] | undefined,
      absentTargets: string[]
    ) => {
      const enriched = enrich(node)
      if (node.type !== 'dialogueNode') return enriched
      return {
        ...enriched,
        // Porte l'anneau de focus de la carte (story 18.9, `index.css`).
        className: TEXT_CARD_NODE_CLASS,
        dragHandle: `.${TEXT_CARD_DRAG_HANDLE_CLASS}`,
        data: { ...enriched.data, incomingOutcomes, absentTargets },
      }
    }
    // Une sélection ou un déplacement ne reconstruit que les nœuds touchés, les
    // autres cartes ne se redessinent pas (20.2).
    return visibleNodes.map((node) => {
      const incomingOutcomes = cardGraph.incomingOutcomes.get(node.id)
      const absentTargets = absentOutcomeTargets(node, cardGraph.nodeIds)
      return reuseUnchanged(
        enrichedCacheRef.current,
        node,
        [
          selectedNodeIds.includes(node.id),
          highlightedNodeIds.includes(node.id),
          highlightedCycleNodes.includes(node.id),
          shownErrors,
          incomingEdgeColorByTarget.get(node.id),
          incomingOutcomes?.join(),
          absentTargets.join(),
        ],
        () => enrichCard(node, incomingOutcomes, absentTargets)
      )
    })
  }, [
    visibleNodes,
    selectedNodeIds,
    shownErrors,
    highlightedNodeIds,
    highlightedCycleNodes,
    incomingEdgeColorByTarget,
    cardGraph.incomingOutcomes,
    cardGraph.nodeIds,
  ])

  // Positions du glisser en cours, posées par-dessus les nœuds déjà dérivés : seuls les nœuds
  // déplacés changent d'identité, donc seules leurs cartes se redessinent (20.2).
  const dragPositions = useGraphViewStore((s) => s.dragPositions)
  const positionedNodes = useMemo(
    () =>
      dragPositions
        ? nodes.map((node) =>
            dragPositions[node.id] ? { ...node, position: dragPositions[node.id] } : node
          )
        : nodes,
    [nodes, dragPositions]
  )
  // Palier « situer » (board `Paliers`) : un cadre par paquet de répliques jamais atteintes,
  // calculé dans le document, sans redisposition. Rien ne s'y clique : les cartes restent à portée.
  const unreachedGroups = useMemo(
    () => (zoomTier === 'situate' ? findUnreachedGroups(documentNodes) : []),
    [zoomTier, documentNodes]
  )
  return useMemo(() => {
    if (unreachedGroups.length === 0) return positionedNodes
    const frames = unreachedFrameNodes(unreachedGroups, positionedNodes)
    return frames.length > 0 ? [...frames, ...positionedNodes] : positionedNodes
  }, [unreachedGroups, positionedNodes])
}
