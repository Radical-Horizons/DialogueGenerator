/**
 * Story 20.25, lot C — le vrai point d'appel : l'en-tête du graphe publie « Actions ▾ » dans la
 * palette CTRL+K seulement dans une scène, sans les commandes d'écriture pour l'invité.
 */
import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GRAPH_ACTIONS_PALETTE_SOURCE } from '../components/graph/useGraphToolbarMenuItems'
import { useCommandPaletteStore } from '../store/commandPaletteStore'
import { useGraphStore } from '../store/graphStore'
import { useRenameMechanicStore } from '../store/renameMechanicStore'
import { makeMockToolbar, renderGraphEditorHeader } from './graphEditorHeaderTestUtils'

const publishedIds = () =>
  (useCommandPaletteStore.getState().commandSources[GRAPH_ACTIONS_PALETTE_SOURCE] ?? []).map((c) => c.id)

describe('GraphEditorHeader — palette CTRL+K (20.25 lot C)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    useGraphStore.getState().resetGraph()
    useCommandPaletteStore.setState({ isOpen: false, commandSources: {} })
    useRenameMechanicStore.setState({ open: false, prefill: null, trigger: null, allowed: false })
  })

  it('dans une scène, la source « graph-actions » porte « Aller à une réplique »', () => {
    renderGraphEditorHeader({
      narrow: false,
      hasActiveDialogue: true,
      canEditGraph: true,
      scene: { viewBarSlot: null },
    })
    expect(publishedIds()).toContain('graph.jump-to-node')
    expect(publishedIds()).toContain('graph.new-node')
  })

  it('invité dans une scène : ni « Nouveau nœud » ni « Générer nœud », et le menu les grise', () => {
    const slot = document.createElement('div')
    document.body.appendChild(slot)
    renderGraphEditorHeader({
      narrow: false,
      toolbar: makeMockToolbar({ showActionsDropdown: true }),
      hasActiveDialogue: true,
      canEditGraph: false,
      canOpenGraphActions: true,
      scene: { viewBarSlot: slot },
    })
    expect(publishedIds()).toContain('graph.jump-to-node')
    expect(publishedIds()).not.toContain('graph.new-node')
    expect(publishedIds()).not.toContain('graph.generate-node')
    expect(within(slot).getByRole('menuitem', { name: 'Nouveau nœud' })).toBeDisabled()
    slot.remove()
  })

  it('« Renommer une mécanique… » (20.19 lot B) : menu et palette quand la scène le permet, rien sinon', () => {
    const slot = document.createElement('div')
    document.body.appendChild(slot)
    const props = {
      narrow: false,
      toolbar: makeMockToolbar({ showActionsDropdown: true }),
      hasActiveDialogue: true,
      canEditGraph: true,
      scene: { viewBarSlot: slot },
    }
    const { unmount } = renderGraphEditorHeader(props)
    expect(publishedIds()).not.toContain('graph.rename-mechanic')
    unmount()

    useRenameMechanicStore.setState({ allowed: true })
    renderGraphEditorHeader(props)
    expect(publishedIds()).toContain('graph.rename-mechanic')
    within(slot).getByRole('menuitem', { name: 'Renommer une mécanique…' }).click()
    expect(useRenameMechanicStore.getState().open).toBe(true)
    slot.remove()
  })

  it('hors scène, rien n’est publié', () => {
    renderGraphEditorHeader({ narrow: false, hasActiveDialogue: true, canEditGraph: true })
    expect(useCommandPaletteStore.getState().commandSources[GRAPH_ACTIONS_PALETTE_SOURCE]).toBeUndefined()
    expect(screen.getByTestId('graph-editor-toolbar')).toBeInTheDocument()
  })
})
