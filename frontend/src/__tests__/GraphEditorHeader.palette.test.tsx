/**
 * Story 20.25, lot C — le vrai point d'appel : l'en-tête du graphe publie « Actions ▾ » dans la
 * palette CTRL+K, réduites à « Aller à une réplique » pour l'invité.
 */
import { within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GRAPH_ACTIONS_PALETTE_SOURCE } from '../components/graph/useGraphToolbarMenuItems'
import { useCommandPaletteStore } from '../store/commandPaletteStore'
import { useGraphStore } from '../store/graphStore'
import { useRenameMechanicStore } from '../store/renameMechanicStore'
import { makeMockToolbar, renderGraphEditorHeader, signInAs } from './graphEditorHeaderTestUtils'

const publishedIds = () =>
  (useCommandPaletteStore.getState().commandSources[GRAPH_ACTIONS_PALETTE_SOURCE] ?? []).map((c) => c.id)

describe('GraphEditorHeader — palette CTRL+K (20.25 lot C)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    useGraphStore.getState().resetGraph()
    useCommandPaletteStore.setState({ isOpen: false, commandSources: {} })
    useRenameMechanicStore.setState({ open: false, prefill: null, trigger: null, allowed: false })
  })

  it('la source « graph-actions » porte « Aller à une réplique », même sans barre de vue montée', () => {
    renderGraphEditorHeader({ viewBarSlot: null })
    expect(publishedIds()).toContain('graph.jump-to-node')
    expect(publishedIds()).toContain('graph.new-node')
  })

  it('sans écriture : ni « Nouvelle réplique » ni « Générer une réplique », et le menu les grise', () => {
    const { slot } = renderGraphEditorHeader({
      toolbar: makeMockToolbar({ showActionsDropdown: true }),
      canEditGraph: false,
    })
    expect(publishedIds()).toContain('graph.jump-to-node')
    expect(publishedIds()).not.toContain('graph.new-node')
    expect(publishedIds()).not.toContain('graph.generate-node')
    expect(within(slot).getByRole('menuitem', { name: 'Nouvelle réplique' })).toHaveAttribute('aria-disabled', 'true')
  })

  it('invité : « Aller à une réplique » seule', () => {
    signInAs('guest')
    renderGraphEditorHeader({ canEditGraph: false })
    expect(publishedIds()).toEqual(['graph.jump-to-node'])
  })

  it('« Renommer une mécanique… » (20.19 lot B) : menu et palette quand la scène le permet, rien sinon', () => {
    const props = { toolbar: makeMockToolbar({ showActionsDropdown: true }) }
    const { unmount } = renderGraphEditorHeader(props)
    expect(publishedIds()).not.toContain('graph.rename-mechanic')
    unmount()

    useRenameMechanicStore.setState({ allowed: true })
    const { slot } = renderGraphEditorHeader(props)
    expect(publishedIds()).toContain('graph.rename-mechanic')
    within(slot).getByRole('menuitem', { name: 'Renommer une mécanique…' }).click()
    expect(useRenameMechanicStore.getState().open).toBe(true)
  })
})
