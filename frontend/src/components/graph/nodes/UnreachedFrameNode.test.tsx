/** Cadre « ▲ JAMAIS ATTEINTES » : ses marges cèdent devant les cartes voisines, le libellé reste lisible. */
import { describe, expect, it } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { ReactFlowProvider, useStoreApi, type NodeProps } from 'reactflow'
import type { UnreachedFrameData } from '../../../utils/unreachedGroups'
import { UnreachedFrameNode } from './UnreachedFrameNode'

function renderFrame(zoom: number, room: { roomAbove: number; roomBelow: number }) {
  let store!: ReturnType<typeof useStoreApi>
  function Grab() {
    store = useStoreApi()
    return null
  }
  const props = { data: { count: 2, ...room } } as NodeProps<UnreachedFrameData>
  render(
    <ReactFlowProvider>
      <Grab />
      <UnreachedFrameNode {...props} />
    </ReactFlowProvider>
  )
  act(() => store.setState({ transform: [0, 0, zoom] }))
  const px = (value: string) => Number.parseFloat(value) * zoom
  const frame = screen.getByTestId('unreached-frame')
  const label = screen.getByText('▲ JAMAIS ATTEINTES — 2')
  return { top: -px(frame.style.top), bottom: -px(frame.style.bottom), labelTop: px(label.style.top) }
}

describe('UnreachedFrameNode', () => {
  it('garde les marges du board quand rien ne le gêne', () => {
    const frame = renderFrame(0.34, { roomAbove: Infinity, roomBelow: 400 })
    expect(frame.top).toBeCloseTo(42)
    expect(frame.bottom).toBeCloseTo(20)
    expect(frame.labelTop).toBeCloseTo(8)
  })

  it('s’arrête avant la carte atteinte du dessus et celle du dessous', () => {
    // 48 px de canvas à 34 % : 16 px à l'écran.
    const frame = renderFrame(0.34, { roomAbove: 48, roomBelow: 48 })
    expect(frame.top).toBeGreaterThan(0)
    expect(frame.top).toBeLessThan(48 * 0.34)
    expect(frame.bottom).toBeLessThan(48 * 0.34)
  })

  it('sans aucune place, le libellé part du haut du paquet, jamais au-dessus', () => {
    const frame = renderFrame(0.2, { roomAbove: 0, roomBelow: 0 })
    expect(frame.top).toBeCloseTo(0)
    expect(frame.bottom).toBeCloseTo(0)
    expect(frame.labelTop).toBe(0)
  })
})
