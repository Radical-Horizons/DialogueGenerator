/**
 * Touches d'une réécriture ouverte (story 20.13) : en capture sur `window`, avant le Script, la
 * revue en série et React Flow. Pendant la proposition, TAB accepte tout, CTRL+→ le changement
 * suivant, ÉCHAP refuse ; juste après une acceptation ou un refus, CTRL+Z les défait.
 */
import { useEffect } from 'react'
import { isComparingReplies } from '../../../store/replyComparisonStore'
import { useRewriteStore } from '../../../store/rewriteStore'

function consume(event: KeyboardEvent): void {
  event.preventDefault()
  event.stopImmediatePropagation()
}

export function handleRewriteKey(event: KeyboardEvent): void {
  const store = useRewriteStore.getState()
  const active = store.active
  if (!active || event.defaultPrevented || isComparingReplies()) return
  const ctrl = event.ctrlKey || event.metaKey
  const { status } = active
  if (event.key === 'Escape' && !ctrl && !event.altKey) {
    // Consommée aussi après coup : ÉCHAP ne ferme que le pied, pas la revue ni la sélection.
    consume(event)
    if (status === 'compose' || status === 'loading' || status === 'proposal') store.refuse()
    else store.close()
    return
  }
  if (status === 'proposal' && event.key === 'Tab' && !ctrl && !event.altKey && !event.shiftKey) {
    consume(event)
    store.acceptAll()
    return
  }
  if (status === 'proposal' && ctrl && !event.altKey && !event.shiftKey && event.key === 'ArrowRight') {
    consume(event)
    store.acceptNext()
    return
  }
  if (ctrl && !event.altKey && !event.shiftKey && (event.code === 'KeyZ' || event.key.toLowerCase() === 'z')) {
    if (store.undoAfterDone()) consume(event)
  }
}

/** Branché par le seul champ qui porte la réécriture. */
export function useRewriteKeys(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return
    window.addEventListener('keydown', handleRewriteKey, true)
    return () => window.removeEventListener('keydown', handleRewriteKey, true)
  }, [enabled])
}
