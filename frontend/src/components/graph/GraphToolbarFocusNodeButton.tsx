/** « Nœud » de la barre du graphe : recentre la vue sur le nœud sélectionné. */
import { NO_SCENE_REASON, SELECT_LINE_REASON } from '../../utils/inactiveReasons'
import { InactiveAction } from '../shared/InactiveAction'
import { useGraphViewStore } from '../../store/graphViewStore'
import { graphToolbarTextEntryStyle } from './graphToolbarTextEntry'
import type { GraphToolbarToolsRowProps } from './graphToolbarTypes'

export function GraphToolbarFocusNodeButton({
  selectedNodeId,
  hasActiveDialogue,
}: Pick<GraphToolbarToolsRowProps, 'selectedNodeId' | 'hasActiveDialogue'>) {
  const reason = !hasActiveDialogue ? NO_SCENE_REASON : selectedNodeId ? null : SELECT_LINE_REASON

  return (
    <InactiveAction reason={reason}>
      <button
        type="button"
        data-testid="btn-focus-selected-node"
        onClick={() => {
          if (selectedNodeId) {
            useGraphViewStore.getState().focusNode(selectedNodeId)
          }
        }}
        style={graphToolbarTextEntryStyle({ disabled: reason !== null })}
        title="Recentrer sur le nœud sélectionné (double-clic sur un nœud)"
        aria-label="Recentrer sur le nœud sélectionné"
      >
        Nœud
      </button>
    </InactiveAction>
  )
}
