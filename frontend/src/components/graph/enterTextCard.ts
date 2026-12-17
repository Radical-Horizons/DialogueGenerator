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
import { estimateTextCardHeight, textCardWidth } from '../../utils/textCardLayout'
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
    width: rendered?.width ?? textCardWidth(stored ?? { data: {} }),
    height: rendered?.height ?? estimateTextCardHeight(stored ?? { data: {} }),
  }
}

/** Marge gardée autour d'une carte amenée dans la vue, en pixels d'écran. */
const VIEW_MARGIN_PX = 20

type CardBox = NonNullable<ReturnType<typeof cardBox>>

/** Centre de vue qui montre la carte à ce zoom (plus haute que la vue : son haut vient en haut). */
function centerOn(box: CardBox, zoom: number, paneHeight: number): { x: number; y: number } {
  const tallerThanPane = paneHeight > 0 && box.height * zoom > paneHeight - 2 * VIEW_MARGIN_PX
  return {
    x: box.x + box.width / 2,
    y: tallerThanPane ? box.y + (paneHeight / 2 - VIEW_MARGIN_PX) / zoom : box.y + box.height / 2,
  }
}

/**
 * Carte pas entière dans la vue : vue centrée sur elle, zoom inchangé. Entière, ou canvas non
 * mesuré : la vue ne bouge pas. Vrai si la vue a bougé.
 */
export function bringCardIntoView(nodeId: string): boolean {
  const { reactFlowInstance: instance, canvasElement } = useGraphViewStore.getState()
  if (!instance || typeof instance.getViewport !== 'function') return false
  const box = cardBox(nodeId)
  if (!box) return false
  const viewport = instance.getViewport()
  const zoom = viewport.zoom
  const paneWidth = canvasElement?.clientWidth ?? 0
  const paneHeight = canvasElement?.clientHeight ?? 0
  if (!paneWidth || !paneHeight) return false
  const left = box.x * zoom + viewport.x
  const top = box.y * zoom + viewport.y
  const right = left + box.width * zoom
  const bottom = top + Math.min(box.height * zoom, paneHeight - 2 * VIEW_MARGIN_PX)
  if (left >= 0 && top >= 0 && right <= paneWidth && bottom <= paneHeight) return false
  const center = centerOn(box, zoom, paneHeight)
  instance.setCenter(center.x, center.y, { zoom, duration: 0 })
  return true
}

/**
 * Comme `bringCardToWriteTier`, pour la carte et une bande à sa droite (l'emplacement à écrire,
 * story 20.11 lot B) : `from` et `width` relatifs au bord gauche de la carte. Un seul `setCenter`,
 * car React Flow applique la vue au cadre suivant (`getViewport` serait encore l'ancienne).
 * Déjà entières au palier « écrire » : la vue ne bouge pas.
 */
export function bringCardSpanToWriteTier(nodeId: string, from: number, width: number): void {
  const { reactFlowInstance: instance, canvasElement } = useGraphViewStore.getState()
  if (!instance || typeof instance.getViewport !== 'function') return
  const card = cardBox(nodeId)
  if (!card) return
  const viewport = instance.getViewport()
  const paneWidth = canvasElement?.clientWidth ?? 0
  const paneHeight = canvasElement?.clientHeight ?? 0
  const box = { ...card, x: card.x + from, width }
  let zoom = viewport.zoom >= ZOOM_TIER_WRITE_MIN ? viewport.zoom : 1
  // Zoomée au-delà de 100 % (petite scène ajustée au chargement) : on recule jusqu'à faire tenir
  // la carte et l'emplacement, jamais sous 100 %.
  if (zoom > 1 && paneWidth && box.width * zoom > paneWidth - 2 * VIEW_MARGIN_PX) {
    zoom = Math.max(1, (paneWidth - 2 * VIEW_MARGIN_PX) / box.width)
  }
  if (zoom === viewport.zoom && paneWidth && paneHeight) {
    const left = box.x * zoom + viewport.x
    const top = box.y * zoom + viewport.y
    const right = left + box.width * zoom
    const bottom = top + Math.min(box.height * zoom, paneHeight - 2 * VIEW_MARGIN_PX)
    if (left >= 0 && top >= 0 && right <= paneWidth && bottom <= paneHeight) return
  }
  const center = centerOn(box, zoom, paneHeight)
  // Plus large que la vue : le bord gauche (la carte) à la marge.
  if (paneWidth && box.width * zoom > paneWidth - 2 * VIEW_MARGIN_PX) {
    center.x = box.x + (paneWidth / 2 - VIEW_MARGIN_PX) / zoom
  }
  instance.setCenter(center.x, center.y, { zoom, duration: 0 })
}

/**
 * Sous le palier « écrire », la vue passe à 100 % centrée sur la carte ; au-dessus, une carte qui
 * n'est pas entière dans la vue y est centrée (plus haute que la vue : son haut vient en haut).
 */
export function bringCardToWriteTier(nodeId: string): void {
  const { reactFlowInstance: instance, canvasElement } = useGraphViewStore.getState()
  if (!instance || typeof instance.getViewport !== 'function') return
  if (instance.getViewport().zoom >= ZOOM_TIER_WRITE_MIN) {
    bringCardIntoView(nodeId)
    return
  }
  const box = cardBox(nodeId)
  if (!box) return
  const center = centerOn(box, 1, canvasElement?.clientHeight ?? 0)
  instance.setCenter(center.x, center.y, { zoom: 1, duration: 0 })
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
