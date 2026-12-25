/** Menu « Disposer ▾ » : espacement et direction des cartes de texte. */
import { theme } from '../../theme'
import { GRAPH_TOOLBAR_DROPDOWN_Z_INDEX } from './graphToolbarConstants'
import { graphToolbarChevronStyle, graphToolbarTextEntryStyle } from './graphToolbarTextEntry'
import type { GraphToolbarToolsRowProps } from './graphToolbarTypes'
import { redesignShadow } from '../../theme/redesignTokens'
import { graphToolbarChrome } from '../../theme/responsiveChrome'

/** « Ordre d'avant » : frères rangés comme dans le graphe d'avant, cartes recalculées sans chevauchement. */
const DIRECTIONS = [
  { value: 'LR', label: 'De gauche à droite' },
  { value: 'TB', label: "De haut en bas (ordre d'avant)" },
] as const

export function GraphToolbarLayoutDropdown({
  canEditGraph,
  showAutoLayoutDropdown,
  setShowAutoLayoutDropdown,
  autoLayoutDropdownRef,
  layoutDirection,
  layoutSpacingMode,
  setLayoutSpacingMode,
  handleAutoLayout,
}: Pick<
  GraphToolbarToolsRowProps,
  | 'canEditGraph'
  | 'showAutoLayoutDropdown'
  | 'setShowAutoLayoutDropdown'
  | 'autoLayoutDropdownRef'
  | 'layoutDirection'
  | 'layoutSpacingMode'
  | 'setLayoutSpacingMode'
  | 'handleAutoLayout'
>) {
  return (
    <div ref={autoLayoutDropdownRef} style={{ position: 'relative' }}>
      <button
        onClick={() => canEditGraph && setShowAutoLayoutDropdown((v) => !v)}
        disabled={!canEditGraph}
        style={graphToolbarTextEntryStyle({ disabled: !canEditGraph, active: showAutoLayoutDropdown })}
        title="Auto-layout (Dagre) — choisir la direction"
        aria-label="Auto-layout (Dagre) — choisir la direction"
      >
        <span>Disposer</span>
        <span style={graphToolbarChevronStyle}>▾</span>
      </button>
      {showAutoLayoutDropdown && (
        <div
          role="listbox"
          aria-label="Direction du layout"
          style={{
            position: 'absolute',
            top: '100%',
            left: 0,
            marginTop: '4px',
            minWidth: '100%',
            padding: '4px 0',
            border: `1px solid ${theme.input.border}`,
            borderRadius: '6px',
            backgroundColor: theme.input.background,
            color: theme.input.color,
            boxShadow: `0 4px 12px ${redesignShadow.a20}`,
            zIndex: GRAPH_TOOLBAR_DROPDOWN_Z_INDEX,
          }}
        >
          <div
            style={{
              padding: '0.4rem 0.75rem 0.25rem',
              fontSize: `${graphToolbarChrome.chipFontSizeRem}rem`,
              fontWeight: 700,
              color: theme.text.secondary,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            Espacement
          </div>
          {(
            [
              { value: 'compact' as const, label: 'Compact' },
              { value: 'normal' as const, label: 'Normal' },
              { value: 'large' as const, label: 'Large' },
            ] as const
          ).map(({ value, label }) => (
            <button
              key={value}
              type="button"
              role="option"
              aria-selected={layoutSpacingMode === value}
              onClick={() => {
                setLayoutSpacingMode(value)
                void handleAutoLayout(layoutDirection)
              }}
              style={{
                display: 'block',
                width: '100%',
                padding: graphToolbarChrome.dropdownItemPadding,
                border: 'none',
                background:
                  layoutSpacingMode === value ? theme.button.default.background : 'transparent',
                color: theme.input.color,
                textAlign: 'left',
                fontSize: `${graphToolbarChrome.dropdownItemFontSizeRem}rem`,
                cursor: 'pointer',
              }}
            >
              {label}
              {layoutSpacingMode === value ? ' ✓' : ''}
            </button>
          ))}
          <div style={{ margin: '0.25rem 0', borderTop: `1px solid ${theme.border.primary}` }} />
          <div
            style={{
              padding: '0.15rem 0.75rem 0.25rem',
              fontSize: `${graphToolbarChrome.chipFontSizeRem}rem`,
              fontWeight: 700,
              color: theme.text.secondary,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            Direction
          </div>
          {DIRECTIONS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              role="option"
              aria-selected={layoutDirection === value}
              onClick={() => {
                setShowAutoLayoutDropdown(false)
                void handleAutoLayout(value)
              }}
              style={{
                display: 'block',
                width: '100%',
                padding: graphToolbarChrome.dropdownItemPadding,
                border: 'none',
                background:
                  layoutDirection === value ? theme.button.default.background : 'transparent',
                color: theme.input.color,
                textAlign: 'left',
                fontSize: `${graphToolbarChrome.dropdownItemFontSizeRem}rem`,
                cursor: 'pointer',
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
