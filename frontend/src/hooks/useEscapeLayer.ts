/**
 * ÉCHAP ferme d'abord ce qui s'est ouvert en dernier par-dessus un popover, un tiroir ou un menu
 * (story 11.3) : une aide dépliée, la raison d'une action inactive, le menu d'une barre. Les popovers
 * et les tiroirs lisent ÉCHAP en capture sur `document` : cette écoute, sur `window`, passe avant eux.
 */
import { useEffect, useRef } from 'react'

interface Layer {
  /** Rend `false` pour laisser la touche à ce qui est dessous. */
  escape: () => boolean | void
}

const layers: Layer[] = []

/** Un champ montre sa liste de suggestions : ÉCHAP la ferme d'abord. */
function suggestionListOpen(): boolean {
  const active = document.activeElement
  if (!active || active.getAttribute('aria-expanded') !== 'true') return false
  const list = active.getAttribute('aria-controls')
  return document.getElementById(list ?? '')?.getAttribute('role') === 'listbox'
}

function onKeyDown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || event.isComposing || suggestionListOpen()) return
  for (const layer of [...layers].reverse()) {
    if (layer.escape() === false) continue
    event.preventDefault()
    event.stopImmediatePropagation()
    return
  }
}

export function useEscapeLayer(active: boolean, onEscape: () => boolean | void): void {
  const onEscapeRef = useRef(onEscape)
  onEscapeRef.current = onEscape
  useEffect(() => {
    if (!active) return
    const layer: Layer = { escape: () => onEscapeRef.current() }
    if (layers.push(layer) === 1) window.addEventListener('keydown', onKeyDown, true)
    return () => {
      layers.splice(layers.indexOf(layer), 1)
      if (layers.length === 0) window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [active])
}
