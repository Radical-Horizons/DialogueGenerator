/**
 * Story 2.14 FR35 : ↶ ↷ suivent les piles du store ; « Disposer ▾ ».
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { screen, act } from '@testing-library/react'
import { useGraphStore } from '../store/graphStore'
import { layer } from '../theme/layers'
import { makeMockToolbar, renderGraphEditorHeader } from './graphEditorHeaderTestUtils'

describe('GraphEditorHeader - Undo/Redo (Story 2.14)', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
  })

  it('↶ ↷ désactivés tant que les piles sont vides', () => {
    renderGraphEditorHeader()
    expect(screen.getByTestId('btn-undo')).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByTestId('btn-redo')).toHaveAttribute('aria-disabled', 'true')
  })

  it('Undo button is enabled after a mutation, Redo disabled; after undo Redo enabled', () => {
    renderGraphEditorHeader()
    act(() => {
      useGraphStore.getState().addNode({
        id: 'n1',
        type: 'dialogueNode',
        position: { x: 0, y: 0 },
        data: { id: 'n1', speaker: '', line: '', choices: [] },
      })
    })
    expect(screen.getByTestId('btn-undo')).toHaveAttribute('aria-disabled', 'false')
    expect(screen.getByTestId('btn-redo')).toHaveAttribute('aria-disabled', 'true')

    act(() => {
      screen.getByTestId('btn-undo').click()
    })
    expect(screen.getByTestId('btn-redo')).toHaveAttribute('aria-disabled', 'false')
  })

  it('allows changing spacing mode from auto-layout dropdown', () => {
    const setLayoutSpacingMode = vi.fn()
    const handleAutoLayout = vi.fn().mockResolvedValue(undefined)
    renderGraphEditorHeader({
      toolbar: makeMockToolbar({
        setLayoutSpacingMode,
        handleAutoLayout,
        showAutoLayoutDropdown: true,
      }),
    })

    screen.getByRole('option', { name: /large/i }).click()

    expect(setLayoutSpacingMode).toHaveBeenCalledWith('large')
    expect(handleAutoLayout).toHaveBeenCalledWith('TB')
  })

  it('keeps toolbar dropdowns above graph side and floating panels', () => {
    renderGraphEditorHeader({
      toolbar: makeMockToolbar({
        showActionsDropdown: true,
        showGameSystemsIntegrationPanel: true,
        showQualityLlmPanel: true,
      }),
    })

    expect(layer.toolMenu).toBeGreaterThan(layer.toolPanel)
    expect(screen.getByRole('menu')).toHaveStyle({
      zIndex: String(layer.toolMenu),
    })
  })
})
