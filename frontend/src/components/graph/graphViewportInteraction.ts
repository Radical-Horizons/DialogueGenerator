import { GRAPH_ZOOM_RANGE } from '../../utils/frameWholeGraph'

/**
 * Options viewport React Flow partagées (Story 17.2 FR119).
 * Valeurs explicites pour éviter une désactivation accidentelle du pan/zoom tactile.
 */
export const GRAPH_VIEWPORT_INTERACTION_OPTIONS = {
  minZoom: GRAPH_ZOOM_RANGE.min,
  maxZoom: GRAPH_ZOOM_RANGE.max,
  panActivationKeyCode: 'Space' as const,
  panOnDrag: true,
  zoomOnScroll: true,
  zoomOnPinch: true,
} as const
