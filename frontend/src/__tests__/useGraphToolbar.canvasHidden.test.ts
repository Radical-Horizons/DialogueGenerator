/**
 * Vue Script (story 20.6) : le graphe reste monté mais masqué. Ses raccourcis de canvas se
 * taisent (SUPPR ne propose pas de supprimer un nœud qu'on ne voit pas) ; CTRL+Z annule toujours.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { act, fireEvent, renderHook } from '@testing-library/react'
import { useGraphToolbar } from '../hooks/useGraphToolbar'
import { useGraphStore } from '../store/graphStore'
import { toastManager } from '../components/shared/Toast'

vi.mock('../api/graph', () => ({
  loadGraph: vi.fn(),
  saveGraph: vi.fn(),
  saveGraphAndWrite: vi.fn(),
  generateNode: vi.fn(),
  validateGraph: vi.fn(),
  calculateLayout: vi.fn(),
}))

describe('useGraphToolbar — canvas masqué', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    act(() => {
      useGraphStore.getState().addNode({
        id: 'START',
        type: 'dialogueNode',
        position: { x: 0, y: 0 },
        data: { id: 'START', speaker: 'A', line: 'Bonjour' },
      })
      useGraphStore.getState().setSelectedNode('START')
    })
  })

  it('SUPPR avec un nœud sélectionné ne fait rien ; CTRL+Z annule encore', () => {
    renderHook(() => useGraphToolbar(vi.fn(), 'dialogue.json', false, true))
    act(() => {
      fireEvent.keyDown(window, { key: 'Delete' })
    })
    expect(useGraphStore.getState().nodes.some((n) => n.id === 'START')).toBe(true)

    act(() => {
      fireEvent.keyDown(window, { key: 'z', ctrlKey: true })
    })
    expect(useGraphStore.getState().nodes.some((n) => n.id === 'START')).toBe(false)
  })

  it('canvas affiché : SUPPR retire la réplique sans question et propose d’annuler (20.18 lot C)', () => {
    toastManager.clear()
    renderHook(() => useGraphToolbar(vi.fn(), 'dialogue.json', false, false))
    act(() => {
      fireEvent.keyDown(window, { key: 'Delete' })
    })
    expect(useGraphStore.getState().nodes.some((n) => n.id === 'START')).toBe(false)
    expect(toastManager.getToasts().at(-1)?.message).toBe('Réplique supprimée')
  })
})
