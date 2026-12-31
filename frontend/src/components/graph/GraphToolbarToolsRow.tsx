/** Outils de lecture du Graphe dans la barre de vue : Qualités ▾ (auteur), Rechercher et « ? ». */
import { GRAPH_SHORTCUT_KEYS } from '../../utils/graphShortcutKeys'
import { formatShortcutLabel } from '../../utils/generalShortcuts'
import { GraphToolbarQualityDropdown } from './GraphToolbarQualityDropdown'
import { GraphToolbarShortcutsButton } from './GraphToolbarShortcutsButton'
import { graphToolbarTextEntryStyle } from './graphToolbarTextEntry'
import type { GraphToolbarToolsRowProps } from './graphToolbarTypes'

const SEARCH_BUTTON_TITLE = `Rechercher dans le graphe (${formatShortcutLabel(GRAPH_SHORTCUT_KEYS.search)})`

export function GraphToolbarToolsRow(props: GraphToolbarToolsRowProps) {
  const { hasActiveDialogue, showQuality, showSearch, showSearchBar, toggleSearch } = props

  return (
    <>
      {showQuality && <GraphToolbarQualityDropdown {...props} />}
      {showSearch && (
        <button
          type="button"
          data-testid="btn-search-graph"
          onClick={toggleSearch}
          disabled={!hasActiveDialogue}
          style={graphToolbarTextEntryStyle({ disabled: !hasActiveDialogue, active: showSearchBar })}
          title={SEARCH_BUTTON_TITLE}
        >
          Rechercher
        </button>
      )}
      <GraphToolbarShortcutsButton
        showShortcutsTooltip={props.showShortcutsTooltip}
        setShowShortcutsTooltip={props.setShowShortcutsTooltip}
      />
    </>
  )
}
