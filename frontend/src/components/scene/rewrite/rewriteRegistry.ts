/**
 * CTRL+K « Réécrire une sélection » (story 20.13) : un seul écouteur, en capture sur `window`,
 * avant la palette, le Script, la revue et React Flow. Il cherche parmi les champs inscrits celui
 * qui porte une sélection non vide (champ ouvert ou texte rendu) ; à défaut, le dernier repli
 * inscrit (revue en série : toute la réplique). Sans rien, la touche passe : la palette s'ouvre.
 */
import { isComparingReplies } from '../../../store/replyComparisonStore'
import { useRewriteStore } from '../../../store/rewriteStore'
import type { RewriteSpanField } from '../../../types/graph'

export interface RewriteFieldEntry {
  /** Conteneur du champ : lecture ou `<textarea>`. */
  readonly container: HTMLElement
  /** Plage sélectionnée en positions brutes, ou `null`. */
  selection: () => [number, number] | null
  /** Ouvre la réécriture sur la plage ; faux si elle est refusée. */
  openRange: (start: number, end: number) => boolean
  /** Ouvre la réécriture sur tout le texte. */
  openWhole: () => boolean
  /** Champ visé (relecture, story 20.14 lot B : « réécrire » et « corriger » d'une note). */
  target?: { nodeId: string; field: RewriteSpanField; choiceKey: string | null }
  /** Ouvre le champ d'écriture, la plage sélectionnée ; faux s'il ne peut pas s'ouvrir. */
  editRange?: (start: number, end: number) => boolean
}

const entries = new Set<RewriteFieldEntry>()
const fallbacks: Array<() => boolean> = []
let listening = false

const isRewriteKey = (event: KeyboardEvent) =>
  (event.ctrlKey || event.metaKey) &&
  !event.altKey &&
  !event.shiftKey &&
  (event.code === 'KeyK' || event.key.toLowerCase() === 'k')

function consume(event: KeyboardEvent): void {
  event.preventDefault()
  event.stopImmediatePropagation()
}

function onKeyDown(event: KeyboardEvent): void {
  if (!isRewriteKey(event) || event.defaultPrevented || isComparingReplies()) return
  const status = useRewriteStore.getState().active?.status
  // Une proposition est ouverte : CTRL+K ne lance ni la palette ni une seconde réécriture.
  if (status === 'compose' || status === 'loading' || status === 'proposal') {
    consume(event)
    return
  }
  for (const entry of entries) {
    const range = entry.selection()
    if (range && range[0] < range[1] && entry.openRange(range[0], range[1])) {
      consume(event)
      return
    }
  }
  for (let index = fallbacks.length - 1; index >= 0; index--) {
    if (fallbacks[index]()) {
      consume(event)
      return
    }
  }
}

function sync(): void {
  const needed = entries.size > 0 || fallbacks.length > 0
  if (needed && !listening) window.addEventListener('keydown', onKeyDown, true)
  if (!needed && listening) window.removeEventListener('keydown', onKeyDown, true)
  listening = needed
}

export function registerRewriteField(entry: RewriteFieldEntry): () => void {
  entries.add(entry)
  sync()
  return () => {
    entries.delete(entry)
    sync()
  }
}

/** Repli sans sélection : appelé seulement si aucun champ n'a de sélection. */
export function registerRewriteFallback(fallback: () => boolean): () => void {
  fallbacks.push(fallback)
  sync()
  return () => {
    const index = fallbacks.lastIndexOf(fallback)
    if (index >= 0) fallbacks.splice(index, 1)
    sync()
  }
}

/** Champ inscrit dont le conteneur est sous `root` et qui répond à `match`. */
export function rewriteFieldWithin(
  root: HTMLElement,
  match: (container: HTMLElement) => boolean = () => true,
): RewriteFieldEntry | undefined {
  for (const entry of entries) {
    if (root.contains(entry.container) && match(entry.container)) return entry
  }
  return undefined
}

/**
 * Champ inscrit qui écrit ce texte : celui du Script d'abord (vue lue), puis tout autre affiché.
 */
export function rewriteFieldFor(
  nodeId: string,
  field: RewriteSpanField,
  choiceKey: string | null,
): RewriteFieldEntry | undefined {
  const matching = [...entries].filter(
    (entry) =>
      entry.target?.nodeId === nodeId &&
      entry.target.field === field &&
      (field === 'line' || entry.target.choiceKey === choiceKey) &&
      entry.container.isConnected,
  )
  const visible = (entry: RewriteFieldEntry) => entry.container.closest('[hidden], [style*="display: none"]') === null
  return (
    matching.find((entry) => visible(entry) && entry.container.closest('[data-testid="script-view"]') !== null) ??
    matching.find(visible) ??
    matching[0]
  )
}
