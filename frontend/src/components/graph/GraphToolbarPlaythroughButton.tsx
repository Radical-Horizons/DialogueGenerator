/** « Jouer » de la barre du graphe : ouvre la vue Jouer de la scène. */
import { graphToolbarTextEntryStyle } from './graphToolbarTextEntry'
import type { GraphToolbarToolsRowProps } from './graphToolbarTypes'

export function GraphToolbarPlaythroughButton({
  hasActiveDialogue,
  onOpenPlayView,
}: Pick<GraphToolbarToolsRowProps, 'hasActiveDialogue' | 'onOpenPlayView'>) {
  return (
    <button
      type="button"
      data-testid="btn-scenario-playthrough"
      disabled={!hasActiveDialogue}
      onClick={onOpenPlayView}
      style={graphToolbarTextEntryStyle({ disabled: !hasActiveDialogue })}
      title="Jouer la scène — vue Jouer (P)"
    >
      Jouer
    </button>
  )
}
