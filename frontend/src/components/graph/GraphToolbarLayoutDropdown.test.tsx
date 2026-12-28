/** Story 20.7 : « Disposer ▾ » propose les deux dispositions des cartes et garde l'espacement. */
import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { GraphToolbarLayoutDropdown } from './GraphToolbarLayoutDropdown'

describe('GraphToolbarLayoutDropdown', () => {
  it("« De gauche à droite » et « De haut en bas (ordre d'avant) », espacement gardé", () => {
    const handleAutoLayout = vi.fn()
    render(
      <GraphToolbarLayoutDropdown
        sceneBlocked={null}
        readOnlyReason={null}
        phone={false}
        showAutoLayoutDropdown
        setShowAutoLayoutDropdown={vi.fn()}
        autoLayoutDropdownRef={{ current: null }}
        layoutDirection="LR"
        layoutSpacingMode="normal"
        setLayoutSpacingMode={vi.fn()}
        handleAutoLayout={handleAutoLayout}
      />
    )
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Compact',
      'Normal ✓',
      'Large',
      'De gauche à droite',
      "De haut en bas (ordre d'avant)",
    ])
    expect(screen.getByRole('option', { name: 'De gauche à droite' })).toHaveAttribute(
      'aria-selected',
      'true'
    )

    fireEvent.click(screen.getByRole('option', { name: "De haut en bas (ordre d'avant)" }))
    expect(handleAutoLayout).toHaveBeenCalledWith('TB')
    fireEvent.click(screen.getByRole('option', { name: 'De gauche à droite' }))
    expect(handleAutoLayout).toHaveBeenCalledWith('LR')
  })
})
