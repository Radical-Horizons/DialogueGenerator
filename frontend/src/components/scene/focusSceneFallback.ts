import { useGraphStore } from '../../store/graphStore'

/**
 * Repli du focus à la fermeture quand l'ouvreur a disparu (popover, menu « Actions ▾ ») : la carte
 * sélectionnée, sinon « Actions ▾ », sinon le premier contrôle de l'en-tête de la scène.
 */
export function focusSceneFallback(): void {
  const active = document.activeElement
  if (active && active !== document.body) return
  const selected = useGraphStore.getState().selectedNodeId
  const candidates = [
    selected ? document.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(selected)}"]`) : null,
    document.querySelector<HTMLElement>('[data-testid="btn-actions-dropdown"]'),
    document.querySelector<HTMLElement>('[data-testid="scene-header"] a, [data-testid="scene-header"] button'),
  ]
  for (const candidate of candidates) {
    if (!candidate) continue
    candidate.focus()
    if (document.activeElement === candidate) return
  }
}
