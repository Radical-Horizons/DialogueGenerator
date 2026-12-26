import type { KeyboardEvent as ReactKeyboardEvent } from 'react'

/** Flèches, Début et Fin entre les entrées d'un `role="menu"` ; les autres touches restent au menu. */
export function moveMenuFocus(event: ReactKeyboardEvent<HTMLElement>): void {
  const items = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])'),
  )
  const index = items.indexOf(document.activeElement as HTMLButtonElement)
  const next = {
    ArrowDown: (index + 1) % items.length,
    ArrowUp: index < 0 ? items.length - 1 : (index - 1 + items.length) % items.length,
    Home: 0,
    End: items.length - 1,
  }[event.key]
  if (next === undefined) return
  event.preventDefault()
  items[next]?.focus()
}
