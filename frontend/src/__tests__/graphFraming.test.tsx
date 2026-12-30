/** Un seul cadrage d'ensemble : AJUSTER et CTRL+0 donnent la même vue que l'ouverture. */
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { ReactFlowProvider, type ReactFlowInstance } from 'reactflow'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GraphCanvas } from '../components/graph/GraphCanvas'
import { SceneCanvasChrome } from '../components/graph/SceneCanvasChrome'
import { useGraphToolbar } from '../hooks/useGraphToolbar'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'
import { expectInactive } from '../testFixtures/inactiveAction'
import { SELECT_LINE_REASON } from '../utils/inactiveReasons'

const frameSpy = vi.fn()
vi.mock('../utils/frameWholeGraph', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/frameWholeGraph')>()),
  frameWholeGraph: (...args: unknown[]) => frameSpy(...args),
}))

beforeEach(() => {
  useGraphStore.getState().resetGraph()
  useGraphViewStore.getState().clearFocus()
  frameSpy.mockClear()
})

it('AJUSTER', async () => {
  const clientWidth = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1400)
  render(
    <ReactFlowProvider>
      <GraphCanvas />
    </ReactFlowProvider>,
  )
  await waitFor(() => expect(useGraphViewStore.getState().reactFlowInstance).not.toBeNull())
  frameSpy.mockClear()
  fireEvent.click(screen.getByRole('button', { name: 'AJUSTER' }))
  expect(frameSpy).toHaveBeenCalledTimes(1)
  expect(frameSpy.mock.calls[0][1]).toBe(useGraphViewStore.getState().canvasElement)
  clientWidth.mockRestore()
})

it('CTRL+0', () => {
  const instance = {} as ReactFlowInstance
  const canvas = document.createElement('div')
  useGraphViewStore.setState({ reactFlowInstance: instance, canvasElement: canvas })
  renderHook(() => useGraphToolbar(vi.fn(), 'scene.json', false, false, 'LR'))
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '0', ctrlKey: true, bubbles: true }))
  })
  expect(frameSpy).toHaveBeenCalledWith(instance, canvas, expect.any(Number))
  useGraphViewStore.setState({ reactFlowInstance: null, canvasElement: null })
})

describe('RECENTRER, dans la barre de zoom', () => {
  const chrome = (narrow: boolean) =>
    render(
      <ReactFlowProvider>
        <SceneCanvasChrome
          zoom={1}
          tierLabel="ÉCRIRE"
          narrow={narrow}
          replyCount={1}
          onZoomOut={vi.fn()}
          onZoomIn={vi.fn()}
          onFit={vi.fn()}
        />
      </ReactFlowProvider>,
    )

  it('sans sélection : inactif, avec sa raison', () => {
    chrome(false)
    expectInactive(screen.getByRole('button', { name: 'RECENTRER' }), SELECT_LINE_REASON)
  })

  it.each([false, true])('recentre la réplique sélectionnée (canvas étroit : %s)', (narrow) => {
    useGraphStore.setState({ selectedNodeId: 'n1' })
    chrome(narrow)
    fireEvent.click(screen.getByRole('button', { name: 'RECENTRER' }))
    expect(useGraphViewStore.getState().focusQueue).toEqual(['n1'])
  })
})
