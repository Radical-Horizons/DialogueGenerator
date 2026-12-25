/** « Nœud » de la barre du graphe : recentre la vue sur le nœud sélectionné. */
import { useGraphViewStore } from '../../store/graphViewStore'
import { graphToolbarTextEntryStyle } from './graphToolbarTextEntry'
import type { GraphToolbarToolsRowProps } from './graphToolbarTypes'

export function GraphToolbarFocusNodeButton({
  selectedNodeId,
  hasActiveDialogue,
}: Pick<GraphToolbarToolsRowProps, 'selectedNodeId' | 'hasActiveDialogue'>) {
  const disabled = !selectedNodeId || !hasActiveDialogue

  return (
    <button
      type="button"
      data-testid="btn-focus-selected-node"
      disabled={disabled}
      onClick={() => {
        if (selectedNodeId) {
          useGraphViewStore.getState().focusNode(selectedNodeId)
        }
      }}
      style={graphToolbarTextEntryStyle({ disabled })}
      title="Recentrer sur le nœud sélectionné (double-clic sur un nœud)"
      aria-label="Recentrer sur le nœud sélectionné"
    >
      Nœud
    </button>
  )
}
