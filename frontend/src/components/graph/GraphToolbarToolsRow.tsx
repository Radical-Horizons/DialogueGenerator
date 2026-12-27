/**
 * Outils de la barre du graphe, dans l'ordre de la maquette 2e :
 * Nœud · Disposer · Jouer · Qualités ▾ · Rech. · ? ; pour l'invité, sans Disposer ni Qualités.
 */
import { selectIsGuest } from '../../store/authSelectors'
import { useAuthStore } from '../../store/authStore'
import { GraphToolbarPlaythroughButton } from './GraphToolbarPlaythroughButton'
import { GraphToolbarFocusNodeButton } from './GraphToolbarFocusNodeButton'
import { GraphToolbarShortcutsButton } from './GraphToolbarShortcutsButton'
import { GraphToolbarLayoutDropdown } from './GraphToolbarLayoutDropdown'
import { GraphToolbarQualityDropdown } from './GraphToolbarQualityDropdown'
import { graphToolbarTextEntryStyle } from './graphToolbarTextEntry'
import { GRAPH_SHORTCUT_KEYS } from '../../utils/graphShortcutKeys'
import { formatShortcut } from '../../hooks/useKeyboardShortcuts'
import type { GraphToolbarToolsRowProps } from './graphToolbarTypes'

const SEARCH_BUTTON_TITLE = `Rechercher dans le graphe (${formatShortcut(GRAPH_SHORTCUT_KEYS.search)})`

export function GraphToolbarToolsRow(props: GraphToolbarToolsRowProps) {
  const {
    hasActiveDialogue,
    showSearchBar,
    setShowSearchBar,
    setHighlightedNodes,
    showShortcutsTooltip,
    setShowShortcutsTooltip,
    selectedNodeId,
    onOpenPlayView,
  } = props
  const isGuest = useAuthStore(selectIsGuest)

  return (
    <>
      <GraphToolbarFocusNodeButton selectedNodeId={selectedNodeId} hasActiveDialogue={hasActiveDialogue} />
      {!isGuest && <GraphToolbarLayoutDropdown {...props} />}
      <GraphToolbarPlaythroughButton hasActiveDialogue={hasActiveDialogue} onOpenPlayView={onOpenPlayView} />
      {!isGuest && <GraphToolbarQualityDropdown {...props} />}
      <button
        type="button"
        data-testid="btn-search-graph"
        onClick={() =>
          setShowSearchBar((v) => {
            if (v) setHighlightedNodes([])
            return !v
          })
        }
        disabled={!hasActiveDialogue}
        style={graphToolbarTextEntryStyle({
          disabled: !hasActiveDialogue,
          active: showSearchBar,
          muted: true,
        })}
        title={SEARCH_BUTTON_TITLE}
        aria-label="Rechercher"
      >
        Rech.
      </button>
      <GraphToolbarShortcutsButton
        showShortcutsTooltip={showShortcutsTooltip}
        setShowShortcutsTooltip={setShowShortcutsTooltip}
      />
    </>
  )
}
