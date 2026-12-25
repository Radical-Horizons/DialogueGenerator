/**
 * Story 2.14 FR35 : ↶ ↷ suivent les piles du store ; « Disposer ▾ » et le badge santé de l'en-tête.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { screen, act } from '@testing-library/react'
import { useGraphStore } from '../store/graphStore'
import {
  GRAPH_TOOLBAR_DROPDOWN_Z_INDEX,
  GRAPH_TOOL_FLOATING_PANEL_Z_INDEX,
} from '../components/graph/graphToolbarConstants'
import { makeMockToolbar, renderGraphEditorHeader } from './graphEditorHeaderTestUtils'

describe('GraphEditorHeader - Undo/Redo (Story 2.14)', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
  })

  it('↶ ↷ désactivés tant que les piles sont vides', () => {
    renderGraphEditorHeader()
    expect(screen.getByTestId('btn-undo')).toBeDisabled()
    expect(screen.getByTestId('btn-redo')).toBeDisabled()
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
    expect(screen.getByTestId('btn-undo')).not.toBeDisabled()
    expect(screen.getByTestId('btn-redo')).toBeDisabled()

    act(() => {
      screen.getByTestId('btn-undo').click()
    })
    expect(screen.getByTestId('btn-redo')).not.toBeDisabled()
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

    expect(GRAPH_TOOLBAR_DROPDOWN_Z_INDEX).toBeGreaterThan(GRAPH_TOOL_FLOATING_PANEL_Z_INDEX)
    expect(screen.getByRole('menu')).toHaveStyle({
      zIndex: String(GRAPH_TOOLBAR_DROPDOWN_Z_INDEX),
    })
  })

  it('compresses disconnected warning noise into disconnected branches in the badge', () => {
    useGraphStore.setState({
      nodes: [
        {
          id: 'orphan-root',
          type: 'dialogueNode',
          position: { x: 0, y: 0 },
          data: { id: 'orphan-root', speaker: '', line: '', choices: [] },
        },
        {
          id: 'dangling-test',
          type: 'testNode',
          position: { x: 0, y: 0 },
          data: { id: 'dangling-test', test: 'Esprit:8' },
        },
      ],
      edges: [
        {
          id: 'orphan-edge',
          source: 'orphan-root',
          target: 'dangling-test',
          type: 'smoothstep',
          data: { edgeType: 'choice', choiceIndex: 0 },
        },
      ],
      validationErrors: [
        {
          type: 'orphan_node',
          node_id: 'orphan-root',
          message: 'Orphelin',
          severity: 'warning',
        },
        {
          type: 'unreachable_node',
          node_id: 'orphan-root',
          message: 'Inatteignable',
          severity: 'warning',
        },
        {
          type: 'unreachable_node',
          node_id: 'dangling-test',
          message: 'Inatteignable',
          severity: 'warning',
        },
      ],
    })
    renderGraphEditorHeader()

    expect(screen.getByRole('button', { name: /1 branche déconnectée/i })).toBeInTheDocument()
    expect(screen.queryByText(/3 avertissements/i)).not.toBeInTheDocument()
  })
})
