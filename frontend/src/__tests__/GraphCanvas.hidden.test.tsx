/**
 * Canvas monté mais masqué (vue Script, story 20.6) : le RETOUR ARRIÈRE de React Flow ne doit
 * pas supprimer la sélection qu'on ne voit pas, et l'ajustement attend que le canvas s'affiche.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { render, act } from '@testing-library/react'
import { ReactFlowProvider } from 'reactflow'
import { GraphCanvas } from '../components/graph/GraphCanvas'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'

const fitViewSpy = vi.fn()
const frameSpy = vi.fn()
const deleteKeyCodes: unknown[] = []

vi.mock('reactflow', async (importOriginal) => {
  const mod = await importOriginal<typeof import('reactflow')>()
  const Original = mod.default
  function SpyReactFlow(props: React.ComponentProps<typeof Original>) {
    deleteKeyCodes.push('deleteKeyCode' in props ? props.deleteKeyCode : 'absent')
    return React.createElement(Original, props)
  }
  return {
    ...mod,
    default: SpyReactFlow,
    useReactFlow: () => ({ ...mod.useReactFlow(), fitView: fitViewSpy }),
  }
})

vi.mock('../utils/frameWholeGraph', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/frameWholeGraph')>()),
  frameWholeGraph: () => frameSpy(),
}))

vi.mock('../api/graph', () => ({
  getNodePrompt: vi.fn(),
  generateNode: vi.fn(),
  validateGraph: vi.fn(),
}))

function renderCanvas(hidden: boolean) {
  const element = (h: boolean) =>
    React.createElement(ReactFlowProvider, null, React.createElement(GraphCanvas, { hidden: h }))
  const view = render(element(hidden))
  return { rerender: (h: boolean) => view.rerender(element(h)) }
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 250))
  })
}

describe('GraphCanvas masqué', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    useGraphStore.getState().addNode({
      id: 'n1',
      type: 'dialogueNode',
      position: { x: 0, y: 0 },
      data: { id: 'n1', speaker: 'A', line: 'Bonjour' },
    })
    useGraphStore.setState({ documentId: 'doc-hidden', isLoading: false })
    useGraphViewStore.getState().clearFocus()
    fitViewSpy.mockClear()
    frameSpy.mockClear()
    deleteKeyCodes.length = 0
  })

  it('masqué : aucune touche de suppression ; affiché : celle par défaut de React Flow', () => {
    const view = renderCanvas(true)
    expect(deleteKeyCodes.at(-1)).toBeNull()
    view.rerender(false)
    expect(deleteKeyCodes.at(-1)).toBeUndefined()
  })

  it('l’ajustement initial attend que le canvas s’affiche', async () => {
    // Autre document : les ajustements programmés par le test précédent s'annulent.
    useGraphStore.setState({ documentId: 'doc-hidden-fit' })
    const view = renderCanvas(true)
    await settle()
    expect(frameSpy).not.toHaveBeenCalled()
    view.rerender(false)
    await settle()
    expect(frameSpy).toHaveBeenCalled()
  })

  it('une réplique demandée masqué attend l’affichage, puis elle seule est centrée (lot B)', async () => {
    useGraphStore.setState({ documentId: 'doc-hidden-focus' })
    const view = renderCanvas(true)
    act(() => useGraphStore.getState().jumpToNode('n1'))
    await settle()
    expect(fitViewSpy).not.toHaveBeenCalled()
    expect(useGraphViewStore.getState().focusQueue).toEqual(['n1'])
    view.rerender(false)
    await settle()
    expect(useGraphViewStore.getState().focusQueue).toEqual([])
    expect(frameSpy).not.toHaveBeenCalled()
    expect(fitViewSpy).toHaveBeenCalledTimes(1)
    expect(fitViewSpy.mock.calls[0][0]).toMatchObject({ nodes: [expect.objectContaining({ id: 'n1' })] })
  })
})
