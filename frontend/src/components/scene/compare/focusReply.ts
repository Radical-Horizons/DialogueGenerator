/**
 * Focus sur une réplique de la vue ouverte : sa carte, ou son texte dans le Script, où ↵ écrit (en
 * lecture seule, son bouton « Comparer avec… »). Une carte hors vue n'est pas dans le DOM, et le Script peut encore s'afficher : on attend
 * qu'elle y soit, sans reprendre un focus que l'auteur a porté ailleurs entre-temps.
 */
import { placeCardFocus } from '../../graph/cardTabOrder'
import { focusFallback, isFocusFree } from '../../../utils/returnFocus'

/** Le centrage du graphe part après 100 ms et dure 300 ms. */
const FOCUS_WAIT_MS = 1500

function findReply(nodeId: string): { element: HTMLElement; card: boolean } | null {
  const id = CSS.escape(nodeId)
  const block = document.querySelector<HTMLElement>(`[data-block="${id}"]`)
  const element =
    block?.querySelector<HTMLElement>('[data-testid="dialogue-line-read"][tabindex="0"]') ??
    block?.querySelector<HTMLElement>('[data-testid="compare-with-button"]')
  if (element) return { element, card: false }
  const card = document.querySelector<HTMLElement>(
    `[data-testid="scene-graph-pane"]:not([style*="display: none"]) .react-flow__node[data-id="${id}"]`,
  )
  return card ? { element: card, card: true } : null
}

export function focusReply(nodeId: string): void {
  const origin = document.activeElement
  const deadline = Date.now() + FOCUS_WAIT_MS
  const attempt = () => {
    const active = document.activeElement
    if (!isFocusFree(active) && active !== origin) return
    const found = findReply(nodeId)
    if (found?.card) placeCardFocus(found.element)
    else found?.element.focus({ preventScroll: true })
    if (found && document.activeElement === found.element) return
    if (Date.now() < deadline) requestAnimationFrame(attempt)
    else focusFallback()
  }
  attempt()
}
