/**
 * Story 20.7 : dans la scène, « Disposer ▾ » ne propose que les deux dispositions des cartes ;
 * hors scène, les quatre directions de toujours.
 */
import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { GraphToolbarLayoutDropdown } from './GraphToolbarLayoutDropdown'
import type { GraphToolbarToolsRowProps } from './graphToolbarTypes'
import { graphToolbarChrome } from '../../theme/responsiveChrome'

function props(overrides: Partial<GraphToolbarToolsRowProps> = {}): GraphToolbarToolsRowProps {
  const chrome = graphToolbarChrome.comfortable
  return {
    mode: 'comfort-tools',
    isNarrowToolbar: false,
    chrome,
    chromeStyles: {
      graphChromeTouch: {},
      graphChromeTouchNarrow: {},
      effectiveButtonPadding: chrome.buttonPadding,
      effectiveButtonFontSizeRem: chrome.buttonFontSizeRem,
    },
    canEditGraph: true,
    hasActiveDialogue: true,
    isStandalone: false,
    canUndoNow: false,
    canRedoNow: false,
    undo: vi.fn(),
    redo: vi.fn(),
    showSearchBar: false,
    setShowSearchBar: vi.fn(),
    setHighlightedNodes: vi.fn(),
    showAutoLayoutDropdown: true,
    setShowAutoLayoutDropdown: vi.fn(),
    autoLayoutDropdownRef: { current: null },
    layoutDirection: 'TB',
    layoutSpacingMode: 'normal',
    setLayoutSpacingMode: vi.fn(),
    handleAutoLayout: vi.fn(),
    showActionsDropdown: false,
    setShowActionsDropdown: vi.fn(),
    actionsDropdownRef: { current: null },
    actionsDropdownBtnRef: { current: null },
    showValidationToolsDropdown: false,
    setShowValidationToolsDropdown: vi.fn(),
    validationToolsDropdownRef: { current: null },
    renderActionsMenuItems: () => null,
    renderQualityMenuItems: () => null,
    showShortcutsTooltip: false,
    setShowShortcutsTooltip: vi.fn(),
    selectedNodeId: null,
    scenarioPlaythroughActive: false,
    onToggleScenarioPlaythrough: vi.fn(),
    ...overrides,
  }
}

const directions = () =>
  screen
    .getAllByRole('option')
    .map((option) => option.textContent)
    .filter((label) => !/^(compact|normal|large)( ✓)?$/i.test(label ?? ''))

describe('GraphToolbarLayoutDropdown', () => {
  it('hors scène : TB, LR, BT, RL', () => {
    render(<GraphToolbarLayoutDropdown {...props()} />)
    expect(directions()).toEqual([
      'TB (Haut-Bas)',
      'LR (Gauche-Droite)',
      'BT (Bas-Haut)',
      'RL (Droite-Gauche)',
    ])
  })

  it("en scène : « De gauche à droite » et « De haut en bas (ordre d'avant) », espacement gardé", () => {
    const handleAutoLayout = vi.fn()
    render(
      <GraphToolbarLayoutDropdown
        {...props({ textCardsLayout: true, layoutDirection: 'LR', handleAutoLayout })}
      />
    )
    expect(directions()).toEqual(['De gauche à droite', "De haut en bas (ordre d'avant)"])
    expect(screen.getByRole('option', { name: 'De gauche à droite' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    expect(screen.getByText(/espacement/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('option', { name: "De haut en bas (ordre d'avant)" }))
    expect(handleAutoLayout).toHaveBeenCalledWith('TB')
    fireEvent.click(screen.getByRole('option', { name: 'De gauche à droite' }))
    expect(handleAutoLayout).toHaveBeenCalledWith('LR')
  })
})
