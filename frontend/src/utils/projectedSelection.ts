/**
 * Du texte rendu au texte brut : chaque passage que dessine `DialogueLineText` porte le début de son
 * texte dans la réplique (`data-text-start`), `*…*` compris.
 */

/**
 * Position dans le texte brut d'un point de la sélection native, posé dans le nœud texte
 * d'un passage dont `data-text-start` donne le début. `null` hors passage.
 */
function projectPoint(root: HTMLElement, node: globalThis.Node | null, offset: number): number | null {
  if (!node || !root.contains(node)) return null
  const element = node.nodeType === globalThis.Node.TEXT_NODE ? node.parentElement : (node as Element)
  const segment = element?.closest<HTMLElement>('[data-text-start]')
  if (!segment || !root.contains(segment)) return null
  const textStart = Number(segment.dataset.textStart)
  if (!Number.isFinite(textStart)) return null
  if (node.nodeType === globalThis.Node.TEXT_NODE) return textStart + offset
  return offset === 0 ? textStart : textStart + (segment.textContent ?? '').length
}

/** Sélection native de la page, en positions du texte brut : point cliqué ou plage glissée. Hors passage : fin. */
export function projectedSelection(root: HTMLElement, text: string): [number, number] {
  const clamp = (value: number) => Math.min(Math.max(value, 0), text.length)
  const selection = window.getSelection()
  if (!selection) return [text.length, text.length]
  const anchor = projectPoint(root, selection.anchorNode, selection.anchorOffset)
  if (!selection.isCollapsed) {
    const focus = projectPoint(root, selection.focusNode, selection.focusOffset)
    if (anchor !== null && focus !== null) {
      return [clamp(Math.min(anchor, focus)), clamp(Math.max(anchor, focus))]
    }
  }
  const caret = anchor === null ? text.length : clamp(anchor)
  return [caret, caret]
}
