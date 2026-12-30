import { useGraphStore } from '../../store/graphStore'
import { focusPageTitle, isFocusFree } from '../../utils/returnFocus'
import { placeCardFocus } from './cardTabOrder'

/** Une carte hors de la vue n'est pas dans le DOM : « Aller à une réplique » l'y amène en 400 ms. */
const CARD_WAIT_MS = 700

/** Repli du focus dans une scène (`registerFocusFallback`) : la carte sélectionnée, si le Graphe est affiché. */
export function focusSelectedCard(): boolean {
  const nodeId = useGraphStore.getState().selectedNodeId
  const pane = document.querySelector('[data-testid="scene-graph-pane"]:not([style*="display: none"])')
  if (!nodeId || !pane) return false
  const deadline = Date.now() + CARD_WAIT_MS
  const attempt = () => {
    if (!isFocusFree()) return
    const card = pane.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(nodeId)}"]`)
    if (card) placeCardFocus(card)
    if (card && document.activeElement === card) return
    if (Date.now() < deadline) requestAnimationFrame(attempt)
    else focusPageTitle()
  }
  attempt()
  return true
}
