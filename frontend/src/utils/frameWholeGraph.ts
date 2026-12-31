import { getNodesBounds, getViewportForBounds, type ReactFlowInstance, type Rect, type Viewport } from 'reactflow'
import { ZOOM_TIER_READ_MIN, ZOOM_TIER_WRITE_MIN } from './zoomTiers'

export const GRAPH_ZOOM_RANGE = { min: 0.1, max: 2 } as const
/** Au-delà de 100 %, une scène d'une seule carte s'ouvrait plus grosse que les autres (179 %). */
const FRAME_ZOOM_MAX = 1

/** Posé sur ce qui flotte dans le coin bas droit du canvas : barre de zoom, carte. */
export const CANVAS_CORNER_CHROME = { 'data-canvas-corner': '' } as const

/** Marge autour du graphe, en part de sa taille. */
const PADDING = 0.1
/** Rangée de sélection multiple, posée en haut du canvas : la marge ne suffit pas à dégager la carte du haut. */
const TOP_PX = 32
/** Écart entre le graphe et ce qui flotte dans le coin. */
const GAP_PX = 14

type Size = { width: number; height: number }

/** Place prise dans le coin bas droit, mesurée : elle suit les libellés, le doigt et le canvas étroit. */
function cornerSize(canvas: HTMLElement): Size {
  const pane = canvas.getBoundingClientRect()
  const corner = { width: 0, height: 0 }
  for (const element of canvas.querySelectorAll('[data-canvas-corner]')) {
    const box = element.getBoundingClientRect()
    if (!box.width) continue
    corner.width = Math.max(corner.width, pane.right - box.left + GAP_PX)
    corner.height = Math.max(corner.height, pane.bottom - box.top + GAP_PX)
  }
  return corner
}

/** Vue qui montre `bounds` en entier sans passer sous le coin : à sa gauche ou au-dessus, au plus grand zoom. */
export function viewportBesideCorner(bounds: Rect, pane: Size, corner: Size) {
  const fit = (width: number, height: number) =>
    getViewportForBounds(
      bounds,
      Math.max(width, 1),
      Math.max(height, 1),
      GRAPH_ZOOM_RANGE.min,
      FRAME_ZOOM_MAX,
      PADDING,
    )
  const height = pane.height - TOP_PX
  const left = fit(pane.width - corner.width, height)
  const above = fit(pane.width, height - corner.height)
  const best = left.zoom >= above.zoom ? left : above
  return { ...best, y: best.y + TOP_PX }
}

type FramedFlow = Pick<ReactFlowInstance, 'getNodes' | 'setViewport'>

/** Vue d'ensemble, `null` tant que le canvas est masqué ou que ses cartes ne sont pas mesurées. */
function wholeGraphViewport(instance: FramedFlow, canvas: HTMLElement | null): Viewport | null {
  const nodes = instance.getNodes().filter((node) => !node.hidden)
  if (!canvas?.clientWidth || nodes.length === 0 || nodes.some((node) => !node.width || !node.height)) return null
  const pane = { width: canvas.clientWidth, height: canvas.clientHeight }
  return viewportBesideCorner(getNodesBounds(nodes), pane, cornerSize(canvas))
}

/** Montre tout le graphe : AJUSTER et CTRL+0. Rend la vue demandée, `null` si rien n'est mesuré. */
export function frameWholeGraph(instance: FramedFlow, canvas: HTMLElement | null, duration = 0): Viewport | null {
  const viewport = wholeGraphViewport(instance, canvas)
  if (viewport) instance.setViewport(viewport, { duration })
  return viewport
}

/** Vue qui montre une carte au palier « écrire » : centrée, ou par son haut si elle dépasse du canvas. */
export function viewportOnCard(card: Rect, pane: Size): Viewport {
  const zoom = ZOOM_TIER_WRITE_MIN
  const width = card.width * zoom
  const height = card.height * zoom
  const left = Math.max(GAP_PX, (pane.width - width) / 2)
  const top = Math.max(TOP_PX + GAP_PX, (pane.height - height) / 2)
  return { x: left - card.x * zoom, y: top - card.y * zoom, zoom }
}

/**
 * Vue d'ouverture : la scène entière si elle se lit encore ainsi, sinon la carte `nodeId`, de près.
 * Même contrat que {@link frameWholeGraph}.
 */
export function frameOpening(instance: FramedFlow, canvas: HTMLElement | null, nodeId: string | null): Viewport | null {
  const whole = wholeGraphViewport(instance, canvas)
  if (!whole || !canvas) return null
  const card = instance.getNodes().find((node) => node.id === nodeId && !node.hidden)
  const viewport =
    whole.zoom >= ZOOM_TIER_READ_MIN || !card
      ? whole
      : viewportOnCard(getNodesBounds([card]), { width: canvas.clientWidth, height: canvas.clientHeight })
  instance.setViewport(viewport, { duration: 0 })
  return viewport
}
