/**
 * Vue Script au clavier (story 20.6, lot B) : quand TAB appartient à la vue (aucun contrôle
 * focalisé, rien d'ouvert par-dessus) et comment les flèches parcourent réponses et issues.
 */

const CONTROL_SELECTOR = [
  'button',
  'a[href]',
  'input',
  'textarea',
  'select',
  'summary',
  '[contenteditable=""]',
  '[contenteditable="true"]',
  '[role="button"]',
  '[role="link"]',
  '[role="textbox"]',
  '[role="combobox"]',
  '[role="menuitem"]',
  '[role="option"]',
  '[role="tab"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="switch"]',
  '[role="slider"]',
  '[role="spinbutton"]',
  '[role="searchbox"]',
  '[role="menuitemcheckbox"]',
  '[role="menuitemradio"]',
  '[role="treeitem"]',
  '[role="gridcell"]',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

/** Un contrôle a le focus : TAB garde son sens natif. */
export function isControlFocused(element: Element | null): boolean {
  if (!element || element === document.body || element === document.documentElement) return false
  if ((element as HTMLElement).isContentEditable) return true
  return element.matches(CONTROL_SELECTOR)
}

function isDisplayed(element: Element): boolean {
  for (let node: Element | null = element; node; node = node.parentElement) {
    if (window.getComputedStyle(node).display === 'none') return false
  }
  return true
}

/**
 * Une fenêtre ou un popover est ouvert (palette, réglages, tiroir, popovers de la barre d'état).
 * Ceux du graphe masqué restent montés sans s'afficher : ils ne comptent pas.
 */
export function isModalOpen(): boolean {
  return Array.from(document.querySelectorAll('[aria-modal="true"], [role="dialog"]')).some(isDisplayed)
}

const ROW_SELECTOR = 'li[data-testid="script-response"]'

function focus(element: Element | null | undefined): boolean {
  if (!(element instanceof HTMLElement)) return false
  element.focus()
  return true
}

/**
 * ↑ ↓ entre les réponses (d'un bloc à l'autre), → vers l'issue courante de la réponse suivie à
 * test, ← → entre les issues, ↑ ↓ d'une issue vers les réponses. Le focus seul bouge ; renvoie
 * `true` si la touche a servi.
 */
export function moveScriptFocus(container: HTMLElement, target: Element, key: string): boolean {
  const row = target.closest(ROW_SELECTOR)
  if (!row || !container.contains(row)) return false
  const rows = Array.from(container.querySelectorAll(ROW_SELECTOR))
  const rowIndex = rows.indexOf(row)
  const responseOf = (index: number) => rows[index]?.querySelector('[data-script-response]')

  if (target.matches('[data-script-outcome]')) {
    const pills = Array.from(row.querySelectorAll('[data-script-outcome]'))
    const index = pills.indexOf(target)
    if (key === 'ArrowLeft') return focus(pills[Math.max(0, index - 1)])
    if (key === 'ArrowRight') return focus(pills[Math.min(pills.length - 1, index + 1)])
    if (key === 'ArrowUp') return focus(responseOf(rowIndex))
    if (key === 'ArrowDown') return focus(responseOf(rowIndex + 1))
    return false
  }

  if (!target.matches('[data-script-response], [data-script-response-state]')) return false
  if (key === 'ArrowDown') return focus(responseOf(rowIndex + 1))
  if (key === 'ArrowUp') return focus(responseOf(rowIndex - 1))
  if (key === 'ArrowRight') {
    return focus(row.querySelector('[data-script-outcome][aria-pressed="true"]'))
  }
  return false
}
