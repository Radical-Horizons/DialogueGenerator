/**
 * Focus sur une réplique de la vue ouverte : sa carte, ou son bouton « Comparer avec… » dans le
 * Script. Une carte hors vue n'est pas dans le DOM, et le Script peut encore s'afficher : on attend
 * qu'elle y soit, sans reprendre un focus que l'auteur a porté ailleurs entre-temps.
 */
import { placeCardFocus } from '../../graph/cardTabOrder'
import { focusSceneFallback } from '../focusSceneFallback'

/** Le centrage du graphe part après 100 ms et dure 300 ms. */
const FOCUS_WAIT_MS = 1500

function findReply(nodeId: string): { element: HTMLElement; card: boolean } | null {
  const id = CSS.escape(nodeId)
  const button = document.querySelector<HTMLElement>(`[data-block="${id}"] [data-testid="compare-with-button"]`)
  if (button) return { element: button, card: false }
  const card = document.querySelector<HTMLElement>(
    `[data-testid="scene-graph-pane"]:not([style*="display: none"]) .react-flow__node[data-id="${id}"]`,
  )
  return card ? { element: card, card: true } : null
}

/** `wait` : la réplique s'affiche peut-être plus tard (« aller à ») ; sinon elle est là, ou on se replie. */
export function focusReply(nodeId: string, { wait }: { wait: boolean }): void {
  const origin = document.activeElement
  const deadline = Date.now() + (wait ? FOCUS_WAIT_MS : 0)
  const attempt = () => {
    const active = document.activeElement
    if (active && active !== document.body && active !== origin) return
    const found = findReply(nodeId)
    if (found?.card) placeCardFocus(found.element)
    else found?.element.focus({ preventScroll: true })
    if (found && document.activeElement === found.element) return
    if (Date.now() < deadline) requestAnimationFrame(attempt)
    else focusSceneFallback()
  }
  attempt()
}
