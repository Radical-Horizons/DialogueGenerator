/** Nom à montrer pour un bouton sans texte (« × », « ‹ ») : son `aria-label`, avec sa touche. */

/** Un mot d'au moins deux lettres : le bouton dit déjà ce qu'il fait. */
export const hasWord = (text: string): boolean => /\p{L}{2}/u.test(text)

const KEY_NAMES: Record<string, string> = {
  Control: 'CTRL',
  Alt: 'ALT',
  Shift: 'MAJ',
  Enter: 'ENTRÉE',
  Escape: 'ÉCHAP',
  Backspace: 'RETOUR ARRIÈRE',
}

const shortcutLabel = (keys: string): string =>
  keys
    .split('+')
    .map((key) => KEY_NAMES[key] ?? key)
    .join('+')

/**
 * Bouton ou lien sans mot visible sous `target`, avec le nom à montrer ; `null` : rien à dire, ou déjà
 * dit par sa propre bulle (raison d'une action inactive, « ? » du graphe).
 */
export function iconButtonAt(target: EventTarget | null): { button: HTMLElement; name: string } | null {
  if (!(target instanceof Element)) return null
  const button = target.closest<HTMLElement>('button, a[href]')
  if (!button || button.hasAttribute('data-inactive') || button.hasAttribute('data-own-bubble')) return null
  const label = button.getAttribute('aria-label')
  if (!label || hasWord(button.textContent ?? '')) return null
  const keys = shortcutLabel(button.getAttribute('aria-keyshortcuts') ?? '')
  return { button, name: keys && !label.endsWith(keys) ? `${label} · ${keys}` : label }
}
