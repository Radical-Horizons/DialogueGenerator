/**
 * Ce qu'un déplacement de la vue redessine : rien dans le canvas, et le compteur de zoom seulement
 * quand son pourcentage change. On compte des rendus, jamais une durée.
 */
import { beforeEach, expect, it, vi } from 'vitest'
import React from 'react'
import { act, render, screen } from '@testing-library/react'
import { ReactFlowProvider, useStoreApi, type Viewport } from 'reactflow'
import { GraphCanvas } from '../components/graph/GraphCanvas'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'
import { openScene } from '../testFixtures/openScene'

const canvas = vi.hoisted(() => ({
  renders: 0,
  onMove: undefined as undefined | ((event: unknown, viewport: Viewport) => void),
}))

vi.mock('reactflow', async (importOriginal) => {
  const mod = await importOriginal<typeof import('reactflow')>()
  const ActualReactFlow = mod.default
  return {
    ...mod,
    default: function CountingReactFlow(props: React.ComponentProps<typeof ActualReactFlow>) {
      canvas.renders += 1
      canvas.onMove = props.onMove as typeof canvas.onMove
      return React.createElement(ActualReactFlow, props)
    },
  }
})

let flowStore: ReturnType<typeof useStoreApi>
function CaptureStore() {
  flowStore = useStoreApi()
  return null
}

/** Une image d'un geste : React Flow écrit la vue dans son store, puis appelle `onMove`. */
const frame = ({ x, y, zoom }: Viewport) =>
  act(() => {
    flowStore.setState({ transform: [x, y, zoom] })
    canvas.onMove?.({ type: 'mousemove' }, { x, y, zoom })
  })

beforeEach(() => {
  useGraphStore.getState().resetGraph()
  openScene({
    nodes: [
      { id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { id: 'START', speaker: 'PNJ', line: 'Bonjour', choices: [] } },
    ],
    edges: [],
    documentId: 'forge',
  })
  useGraphViewStore.setState({ zoomTier: 'write' })
  render(
    <ReactFlowProvider>
      <GraphCanvas />
      <CaptureStore />
    </ReactFlowProvider>,
  )
})

it('60 images de déplacement : aucun rendu du canvas', () => {
  const before = canvas.renders
  for (let i = 1; i <= 60; i += 1) frame({ x: i * 4, y: 120, zoom: 1 })
  expect(canvas.renders - before).toBe(0)
})

it('un zoom ne redessine pas le canvas ; le compteur suit le pourcentage', () => {
  const before = canvas.renders
  frame({ x: 0, y: 120, zoom: 0.9 })
  expect(screen.getByTestId('graph-zoom-level')).toHaveTextContent('90 % · ÉCRIRE')
  frame({ x: 0, y: 120, zoom: 0.864 })
  expect(screen.getByTestId('graph-zoom-level')).toHaveTextContent('86 % · ÉCRIRE')
  expect(canvas.renders - before).toBe(0)
})
