import { getNodesBounds, getViewportForBounds, type ReactFlowInstance, type Rect, type Viewport } from 'reactflow'

export const GRAPH_ZOOM_RANGE = { min: 0.1, max: 2 } as const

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
      GRAPH_ZOOM_RANGE.max,
      PADDING,
    )
  const height = pane.height - TOP_PX
  const left = fit(pane.width - corner.width, height)
  const above = fit(pane.width, height - corner.height)
  const best = left.zoom >= above.zoom ? left : above
  return { ...best, y: best.y + TOP_PX }
}

/**
 * Montre tout le graphe : seul cadrage d'ensemble, à l'ouverture, par AJUSTER et par CTRL+0. Sans effet
 * tant que le canvas est masqué ou que ses cartes ne sont pas mesurées. Rend la vue demandée.
 */
export function frameWholeGraph(
  instance: Pick<ReactFlowInstance, 'getNodes' | 'setViewport'>,
  canvas: HTMLElement | null,
  duration = 0,
): Viewport | null {
  const nodes = instance.getNodes().filter((node) => !node.hidden)
  if (!canvas?.clientWidth || nodes.length === 0 || nodes.some((node) => !node.width || !node.height)) return null
  const pane = { width: canvas.clientWidth, height: canvas.clientHeight }
  const viewport = viewportBesideCorner(getNodesBounds(nodes), pane, cornerSize(canvas))
  instance.setViewport(viewport, { duration })
  return viewport
}
