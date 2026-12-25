import { useEffect, useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import type { Edge, Node as ReactFlowNode } from 'reactflow'
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'
import { highlightSelectedOutgoingEdges, markSelectedEdge, toRestingCanvasEdge } from '../../utils/graphEdgeBuilders'
import { gutterEnds, toGutterEdges, type GutterEnd } from '../../utils/textCardGraph'
import { textCardLabel, toTextCardEdges } from '../../utils/textCardLayout'
import { responseLinkOfEdge, unlinkResponse } from '../scene/links/responseLink'

/**
 * Fils donnés à React Flow, et le fil choisi d'un clic, que Suppr ou Retour arrière délie.
 * `unlinkable` faux (canvas masqué, téléphone, lecture seule) : aucun fil ne se choisit.
 */
export function useCanvasEdges(
  visibleNodes: ReactFlowNode[],
  visibleEdges: Edge[],
  farEdgeIds: ReadonlySet<string>,
  unlinkable: boolean
) {
  const { documentId, selectedNodeId, cardsSelected, validationErrors } = useGraphStore(
    useShallow((s) => ({
      documentId: s.documentId,
      selectedNodeId: s.selectedNodeId,
      cardsSelected: s.selectedNodeIds.length > 0,
      validationErrors: s.validationErrors,
    }))
  )
  const zoomTier = useGraphViewStore((s) => s.zoomTier)
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null)
  useEffect(() => {
    setSelectedEdgeId(null)
  }, [documentId])

  const brokenEdgeTargets = useMemo(
    () =>
      new Set(
        validationErrors
          .filter((err) => err.type === 'broken_reference' && err.target)
          .map((err) => err.target!)
      ),
    [validationErrors]
  )
  const restingEdges = useMemo(
    () =>
      visibleEdges
        .filter((edge) => !(edge.sourceHandle && /^choice-\d+$/.test(edge.sourceHandle)))
        .map((edge) => toRestingCanvasEdge(edge, brokenEdgeTargets.has(edge.target))),
    [visibleEdges, brokenEdgeTargets]
  )
  // Clé de contenu : écrire dans une carte ne refait pas les bouts de lien, sauf s'ils la nomment.
  const gutterKey = useMemo(
    () => JSON.stringify(gutterEnds(visibleNodes, visibleEdges, farEdgeIds, textCardLabel)),
    [visibleNodes, visibleEdges, farEdgeIds]
  )
  const gutterEndById = useMemo(
    () => new Map(JSON.parse(gutterKey) as Array<[string, GutterEnd]>),
    [gutterKey]
  )
  // Écran 2e : le chemin sortant du nœud sélectionné passe à l'accent. Les liens n'ont
  // pas d'étiquette : la réponse est écrite en entier sur la carte.
  const neutralOutcomes = zoomTier === 'situate'
  const canvasEdges = useMemo(
    () => toGutterEdges(toTextCardEdges(restingEdges, { neutralOutcomes }), gutterEndById),
    [restingEdges, neutralOutcomes, gutterEndById]
  )
  // Un fil ou des cartes, jamais les deux : les mêmes touches retirent l'un ou les autres.
  useEffect(() => {
    if (cardsSelected) setSelectedEdgeId(null)
  }, [cardsSelected])
  const activeEdgeId = unlinkable ? selectedEdgeId : null
  const edges = useMemo(
    () => markSelectedEdge(highlightSelectedOutgoingEdges(canvasEdges, selectedNodeId, brokenEdgeTargets), activeEdgeId),
    [canvasEdges, selectedNodeId, brokenEdgeTargets, activeEdgeId]
  )
  const onEdgeClick = (_event: unknown, edge: Edge) => {
    if (!unlinkable) return
    useGraphStore.getState().clearSelection()
    setSelectedEdgeId(edge.id)
  }
  const unlinkSelectedEdge = () => {
    const edge = canvasEdges.find(({ id }) => id === activeEdgeId)
    const link = edge && responseLinkOfEdge(edge, useGraphStore.getState().nodes)
    setSelectedEdgeId(null)
    if (link) unlinkResponse(link)
  }
  const edgeShortcut = { enabled: activeEdgeId !== null, handler: unlinkSelectedEdge }
  useKeyboardShortcuts([
    { ...edgeShortcut, key: 'delete', description: 'Délier le fil sélectionné' },
    { ...edgeShortcut, key: 'backspace', description: 'Délier le fil sélectionné' },
    { ...edgeShortcut, key: 'escape', description: 'Désélectionner le fil', handler: () => setSelectedEdgeId(null) },
  ])

  return { edges, onEdgeClick, deselectEdge: () => setSelectedEdgeId(null) }
}
