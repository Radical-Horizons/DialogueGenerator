/**
 * Entrer dans une carte de la scène (story 18.9) : ENTRÉE ou ESPACE sur la carte focalisée, et
 * toute création manuelle (barre d'outils, menu du fond, glisser depuis un port de réponse,
 * « Nœud vide » du panneau). La carte est seule sélectionnée et sa réplique s'ouvre, curseur en fin,
 * par la demande d'édition que sert le champ de la carte (jamais le panneau en scène). Sous 75 %,
 * la vue passe à 100 %, centrée sur la carte ; au-dessus, une carte qui n'est pas entière dans la
 * vue y est centrée.
 */
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'
import { useUiLayoutStore } from '../../store/uiLayoutStore'
import { estimateTextCardHeight, TEXT_CARD_WIDTH } from '../../utils/textCardLayout'
import { ZOOM_TIER_WRITE_MIN } from '../../utils/zoomTiers'

/** Boîte de la carte dans le repère du graphe : mesurée si React Flow l'a rendue, estimée sinon. */
function cardBox(nodeId: string): { x: number; y: number; width: number; height: number } | null {
  const instance = useGraphViewStore.getState().reactFlowInstance
  const rendered = instance?.getNode(nodeId)
  const stored = useGraphStore.getState().nodes.find((node) => node.id === nodeId)
  const position = rendered?.positionAbsolute ?? rendered?.position ?? stored?.position
  if (!position) return null
  return {
    x: position.x,
    y: position.y,
    width: rendered?.width ?? TEXT_CARD_WIDTH,
    height: rendered?.height ?? estimateTextCardHeight(stored ?? { data: {} }),
  }
}

/** Marge gardée autour d'une carte amenée dans la vue, en pixels d'écran. */
const VIEW_MARGIN_PX = 20

/**
 * Sous le palier « écrire », la vue passe à 100 % centrée sur la carte ; au-dessus, une carte qui
 * n'est pas entière dans la vue y est centrée (plus haute que la vue : son haut vient en haut).
 */
export function bringCardToWriteTier(nodeId: string): void {
  const { reactFlowInstance: instance, canvasElement } = useGraphViewStore.getState()
  if (!instance || typeof instance.getViewport !== 'function') return
  const box = cardBox(nodeId)
  if (!box) return
  const viewport = instance.getViewport()
  const below = viewport.zoom < ZOOM_TIER_WRITE_MIN
  const zoom = below ? 1 : viewport.zoom
  const paneHeight = canvasElement?.clientHeight ?? 0
  const centerX = box.x + box.width / 2
  const tallerThanPane = paneHeight > 0 && box.height * zoom > paneHeight - 2 * VIEW_MARGIN_PX
  const centerY = tallerThanPane
    ? box.y + (paneHeight / 2 - VIEW_MARGIN_PX) / zoom
    : box.y + box.height / 2
  if (below) {
    instance.setCenter(centerX, centerY, { zoom, duration: 0 })
    return
  }
  const paneWidth = canvasElement?.clientWidth ?? 0
  if (!paneWidth || !paneHeight) return
  const left = box.x * zoom + viewport.x
  const top = box.y * zoom + viewport.y
  const right = left + box.width * zoom
  const bottom = top + Math.min(box.height * zoom, paneHeight - 2 * VIEW_MARGIN_PX)
  const whole = left >= 0 && top >= 0 && right <= paneWidth && bottom <= paneHeight
  if (!whole) instance.setCenter(centerX, centerY, { zoom, duration: 0 })
}

/**
 * Entre dans la carte : sélection seule ; si `edit`, vue au palier « écrire » et réplique ouverte
 * (invité : la carte se sélectionne, la vue ne bouge pas, rien ne s'ouvre).
 */
export function enterTextCard(nodeId: string, edit: boolean): void {
  useGraphStore.getState().setSelectedNode(nodeId)
  if (!edit) return
  bringCardToWriteTier(nodeId)
  useGraphViewStore.getState().requestNodeEdit(nodeId)
}

/**
 * Carte créée à la main : en scène, on y entre ; faux hors scène (section Graphe de `/`), où
 * l'appelant garde son comportement.
 */
export function enterCreatedTextCard(nodeId: string): boolean {
  if (!useUiLayoutStore.getState().textCards) return false
  enterTextCard(nodeId, true)
  return true
}
