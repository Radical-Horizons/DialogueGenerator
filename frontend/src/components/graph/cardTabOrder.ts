/**
 * TAB entre les cartes de la scène (story 18.9, lot B). Les cartes forment un seul bloc dans l'ordre
 * de TAB de la page ; dedans, TAB et MAJ+TAB suivent l'ordre du flux (`cardFlowOrder`), calculé à la
 * touche sur ce que dessine React Flow (filtres appliqués). Une carte atteinte hors de la vue y est
 * d'abord amenée, zoom inchangé : elle n'est dans le DOM qu'une fois dans la vue
 * (`onlyRenderVisibleElements`), d'où un focus réessayé quelques images. Après la dernière carte
 * (avant la première), le focus sort vers l'élément voisin de la page. Recevoir le focus ne
 * sélectionne ni n'ouvre rien (WCAG 3.2.1).
 */
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'
import { cardFlowOrder } from '../../utils/cardFlowOrder'
import { cardIdOf, OPENING_CARD_ID } from '../../utils/textCardGraph'
import { TEXT_CARD_NODE_CLASS, textCardsDirection } from '../../utils/textCardLayout'
import { isFocusFree } from '../../utils/returnFocus'
import { bringCardIntoView } from './enterTextCard'

const NODES_LAYER = '.react-flow__nodes'
/** Couches du canvas hors du bloc des cartes dans l'ordre de TAB : nœuds, liens, bouts de liens. */
const CANVAS_LAYERS = `${NODES_LAYER}, .react-flow__edges, .react-flow__edgelabel-renderer`
const FOCUSABLE =
  'a[href], button, input, select, textarea, [tabindex], [contenteditable=""], [contenteditable="true"]'
/** Images pendant lesquelles le focus d'une carte amenée en vue se retente. */
const FOCUS_RETRY_FRAMES = 10

let placingFocus = false

/** Vrai pendant que ce module pose lui-même le focus sur une carte : l'entrée n'a pas à le rediriger. */
export function isPlacingCardFocus(): boolean {
  return placingFocus
}

const isCardNode = (node: { className?: string; hidden?: boolean }) =>
  !node.hidden && (node.className ?? '').split(/\s+/).includes(TEXT_CARD_NODE_CLASS)

/** Cartes dessinées, dans l'ordre du flux ; vide sans instance React Flow. */
export function flowOrderedCardIds(): string[] {
  const instance = useGraphViewStore.getState().reactFlowInstance
  if (!instance || typeof instance.getNodes !== 'function') return []
  const cards = instance
    .getNodes()
    .filter(isCardNode)
    .map((node) => ({ id: node.id, position: node.positionAbsolute ?? node.position }))
  return cardFlowOrder(cards, instance.getEdges(), textCardsDirection(useGraphStore.getState().layout))
}

const canvasRoot = (): ParentNode => useGraphViewStore.getState().canvasElement ?? document

function cardElement(nodeId: string): HTMLElement | null {
  const nodes = canvasRoot().querySelectorAll<HTMLElement>(`.react-flow__node.${TEXT_CARD_NODE_CLASS}`)
  return Array.from(nodes).find((node) => node.getAttribute('data-id') === nodeId) ?? null
}

/**
 * Focus posé sur une carte par le code (TAB, sortie d'un champ de la carte) : l'entrée du bloc ne
 * le redirige pas, même si l'élément d'avant a disparu (`relatedTarget` nul).
 */
export function placeCardFocus(element: HTMLElement): void {
  placingFocus = true
  try {
    element.focus({ preventScroll: true })
  } finally {
    placingFocus = false
  }
}

function focusCardElement(nodeId: string, frames: number, origin: Element | null): void {
  const element = cardElement(nodeId)
  if (element) {
    placeCardFocus(element)
    if (document.activeElement === element) return
  }
  if (frames <= 0 || typeof requestAnimationFrame !== 'function') return
  requestAnimationFrame(() => {
    const active = document.activeElement
    // L'auteur a porté le focus ailleurs entre-temps : on le laisse.
    if (!isFocusFree(active) && active !== origin) return
    focusCardElement(nodeId, frames - 1, origin)
  })
}

/** Focus sur la carte, amenée d'abord dans la vue si elle n'y est pas entière (zoom inchangé). */
export function focusCardInFlow(nodeId: string): void {
  const origin = document.activeElement
  bringCardIntoView(nodeId)
  focusCardElement(nodeId, FOCUS_RETRY_FRAMES, origin)
}

function isTabbable(element: HTMLElement): boolean {
  if (element.tabIndex < 0 || (element as HTMLButtonElement).disabled) return false
  if (element.closest('[hidden], [inert]')) return false
  const check = (element as HTMLElement & { checkVisibility?: (options?: object) => boolean }).checkVisibility
  return typeof check === 'function' ? check.call(element, { visibilityProperty: true }) : true
}

/** Premier élément focalisable de la page après le bloc des cartes (avant, à reculons). */
export function pageNeighbourOfCards(backwards: boolean): HTMLElement | null {
  const layer = canvasRoot().querySelector(NODES_LAYER)
  if (!layer) return null
  const candidates = Array.from(document.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (element) => !element.contains(layer) && !element.closest(CANVAS_LAYERS) && isTabbable(element)
  )
  const side = backwards ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING
  const onSide = candidates.filter((element) => layer.compareDocumentPosition(element) & side)
  return (backwards ? onSide[onSide.length - 1] : onSide[0]) ?? null
}

/**
 * TAB (MAJ+TAB) depuis une carte ou le bout de sa chaîne : carte suivante (précédente) du flux,
 * sinon l'élément voisin de la page. Faux si rien n'a pris le focus : le TAB natif s'applique.
 */
export function moveFocusFromCard(fromId: string, backwards: boolean): boolean {
  const order = flowOrderedCardIds()
  if (order.length === 0) return false
  const index = order.indexOf(fromId)
  const next =
    index === -1 ? order[backwards ? order.length - 1 : 0] : order[index + (backwards ? -1 : 1)]
  if (next !== undefined) {
    focusCardInFlow(next)
    return true
  }
  const neighbour = pageNeighbourOfCards(backwards)
  if (!neighbour) return false
  neighbour.focus()
  return true
}

/**
 * Carte d'entrée d'un focus clavier venu d'hors du bloc : la dernière carte qui a eu le focus ;
 * à défaut la carte sélectionnée ; à défaut l'ouverture (en avançant) ou la dernière du flux.
 */
export function entryCardId(lastFocusedId: string | null, backwards: boolean): string | null {
  const order = flowOrderedCardIds()
  if (order.length === 0) return null
  if (lastFocusedId !== null && order.includes(lastFocusedId)) return lastFocusedId
  const { selectedNodeId, nodes } = useGraphStore.getState()
  const selected = selectedNodeId ? cardIdOf(selectedNodeId, nodes) : null
  if (selected !== null && order.includes(selected)) return selected
  if (backwards) return order[order.length - 1]
  return order.includes(OPENING_CARD_ID) ? OPENING_CARD_ID : order[0]
}

/** L'élément est-il dans le bloc des cartes (une carte ou ce qu'elle contient) ? */
export function isInCardBlock(element: Element | null): boolean {
  return element !== null && element.closest(NODES_LAYER) !== null
}

/** L'élément précède-t-il le bloc des cartes dans l'ordre du document ? */
export function precedesCardBlock(element: Element): boolean {
  const layer = canvasRoot().querySelector(NODES_LAYER)
  return layer !== null && (layer.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_PRECEDING) !== 0
}
