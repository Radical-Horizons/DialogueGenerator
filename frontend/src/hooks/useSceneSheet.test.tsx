import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { useGraphStore } from '../store/graphStore'
import { useSceneSheet } from './useSceneSheet'

const node = (id: string, speaker: string) => ({
  id,
  type: 'dialogueNode',
  position: { x: 0, y: 0 },
  data: { id, speaker, line: 'Bonjour.', choices: [] },
})

describe('useSceneSheet — fiche déduite', () => {
  beforeEach(() => {
    useGraphStore.setState({ scene: null, nodes: [node('START', 'Voknir'), node('node-a', 'Voknir')] })
  })

  it('un déplacement ne recalcule pas la fiche, un changement de locuteur oui', () => {
    let renders = 0
    const { result } = renderHook(() => {
      renders += 1
      return useSceneSheet().sheet
    })
    const before = result.current
    const rendersBefore = renders

    act(() => useGraphStore.getState().moveNodes({ 'node-a': { x: 60, y: 30 } }))
    expect(useGraphStore.getState().nodes[1].position).toEqual({ x: 60, y: 30 })
    expect(result.current).toBe(before)
    expect(renders).toBe(rendersBefore)

    act(() => useGraphStore.setState({ nodes: [node('START', 'Uresaïr'), node('node-a', 'Uresaïr')] }))
    expect(result.current).not.toBe(before)
    expect(JSON.stringify(result.current)).toContain('Uresaïr')
  })
})
