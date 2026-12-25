/**
 * Fil entre deux cartes, sans étiquette : la réponse est écrite sur la carte. Son coude s'écarte
 * un peu plus à chaque réponse, pour que les fils d'une même carte ne se recouvrent pas.
 */
import { memo } from 'react'
import { BaseEdge, getSmoothStepPath, type EdgeProps } from 'reactflow'
import { choiceEdgeOffset } from '../../../utils/choiceEdgeGeometry'

interface CardLinkData {
  edgeType?: string
  choiceIndex?: number
}

export const CardLinkEdge = memo(function CardLinkEdge({
  id,
  sourceX,
  sourceY,
  sourcePosition,
  targetX,
  targetY,
  targetPosition,
  style,
  markerEnd,
  markerStart,
  interactionWidth,
  data,
}: EdgeProps<CardLinkData>) {
  const [path] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    offset: data?.edgeType === 'choice' ? choiceEdgeOffset(data.choiceIndex) : undefined,
  })
  return (
    <BaseEdge
      id={id}
      path={path}
      style={style}
      markerEnd={markerEnd}
      markerStart={markerStart}
      interactionWidth={interactionWidth}
    />
  )
})
