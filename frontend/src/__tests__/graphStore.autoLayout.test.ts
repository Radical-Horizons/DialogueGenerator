/**
 * Story 2.13 FR34: auto-layout (Dagre) réorganise les nœuds et persiste (markDirty).
 * AC #1, #2 : applyAutoLayout(direction) met à jour les positions et déclenche la persistance.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'
import { estimateTextCardHeight } from '../utils/textCardLayout'
import type { Node } from 'reactflow'

vi.mock('../api/graph', () => ({
  saveGraphAndWrite: vi.fn(),
  generateNode: vi.fn(),
  validateGraph: vi.fn(),
}))

function addDialogueNode(id: string, position: { x: number; y: number }): void {
  const node: Node = {
    id,
    type: 'dialogueNode',
    position,
    data: { id, speaker: '', line: '', choices: [] },
  }
  useGraphStore.getState().addNode(node)
}

describe('graphStore - Auto-layout (Story 2.13 FR34)', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
  })

  describe('applyAutoLayout(TB)', () => {
    it('updates node positions and store reflects layouted nodes (AC #1, #2)', () => {
      addDialogueNode('n1', { x: 0, y: 0 })
      addDialogueNode('n2', { x: 100, y: 0 })
      addDialogueNode('n3', { x: 200, y: 0 })
      const { connectNodes, applyAutoLayout } = useGraphStore.getState()
      connectNodes('n1', 'n2', 0, 'choice')
      connectNodes('n2', 'n3', 0, 'choice')

      const stateBefore = useGraphStore.getState()
      const positionsBefore = stateBefore.nodes.map((n) => ({ id: n.id, ...n.position }))

      applyAutoLayout('TB')

      const stateAfter = useGraphStore.getState()
      const positionsAfter = stateAfter.nodes.map((n) => ({ id: n.id, ...n.position }))
      expect(stateAfter.nodes).toHaveLength(3)
      expect(positionsAfter).not.toEqual(positionsBefore)

      const n1 = stateAfter.nodes.find((n) => n.id === 'n1')
      const n2 = stateAfter.nodes.find((n) => n.id === 'n2')
      const n3 = stateAfter.nodes.find((n) => n.id === 'n3')
      expect(n1?.position).toBeDefined()
      expect(n2?.position).toBeDefined()
      expect(n3?.position).toBeDefined()
      expect(n1!.position.y).toBeLessThanOrEqual(n2!.position.y + 150)
      expect(n2!.position.y).toBeLessThanOrEqual(n3!.position.y + 150)

      const positions = stateAfter.nodes.map((n) => n.position)
      for (let i = 0; i < positions.length; i++) {
        for (let j = i + 1; j < positions.length; j++) {
          const dx = Math.abs(positions[i].x - positions[j].x)
          const dy = Math.abs(positions[i].y - positions[j].y)
          expect(dx >= 50 || dy >= 50).toBe(true)
        }
      }
    })

    it('calls markDirty after layout so changes are persisted (AC #1, ADR-006)', () => {
      addDialogueNode('a', { x: 0, y: 0 })
      addDialogueNode('b', { x: 50, y: 50 })
      useGraphStore.getState().connectNodes('a', 'b', 0, 'choice')

      const store = useGraphStore.getState()
      const markDirtySpy = vi.spyOn(store, 'markDirty')
      markDirtySpy.mockClear()

      store.applyAutoLayout('TB')

      expect(markDirtySpy).toHaveBeenCalledTimes(1)
      expect(useGraphStore.getState().hasUnsavedChanges).toBe(true)
    })

    it('keeps generous vertical spacing between ranks for readability', () => {
      addDialogueNode('root', { x: 0, y: 0 })
      addDialogueNode('child', { x: 0, y: 0 })
      addDialogueNode('grandchild', { x: 0, y: 0 })
      const { connectNodes, applyAutoLayout } = useGraphStore.getState()
      connectNodes('root', 'child', 0, 'choice')
      connectNodes('child', 'grandchild', 0, 'choice')

      applyAutoLayout('TB')

      const state = useGraphStore.getState()
      const root = state.nodes.find((n) => n.id === 'root')
      const child = state.nodes.find((n) => n.id === 'child')
      const grandchild = state.nodes.find((n) => n.id === 'grandchild')
      expect(root).toBeDefined()
      expect(child).toBeDefined()
      expect(grandchild).toBeDefined()
      expect(child!.position.y - root!.position.y).toBeGreaterThanOrEqual(300)
      expect(grandchild!.position.y - child!.position.y).toBeGreaterThanOrEqual(300)
    })

    it('fait place aux cartes de la lentille à l’écran, plus hautes en Technique', () => {
      addDialogueNode('n1', { x: 0, y: 0 })
      addDialogueNode('n2', { x: 0, y: 0 })
      const gapIn = (lens: 'texte' | 'technique') => {
        useGraphViewStore.setState({ sceneLens: lens })
        useGraphStore.getState().applyAutoLayout('LR')
        const [first, second] = useGraphStore.getState().nodes
        return Math.abs(first.position.y - second.position.y)
      }
      try {
        const technicalHeight = estimateTextCardHeight(useGraphStore.getState().nodes[0], { technical: true })
        expect(gapIn('texte')).toBeLessThan(technicalHeight)
        expect(gapIn('technique')).toBeGreaterThan(technicalHeight)
      } finally {
        useGraphViewStore.setState({ sceneLens: 'texte' })
      }
    })

    it('adapts spacing when switching between compact and large modes', () => {
      addDialogueNode('root', { x: 0, y: 0 })
      addDialogueNode('child', { x: 0, y: 0 })
      addDialogueNode('grandchild', { x: 0, y: 0 })
      const store = useGraphStore.getState()
      store.connectNodes('root', 'child', 0, 'choice')
      store.connectNodes('child', 'grandchild', 0, 'choice')

      store.setLayoutSpacingMode('compact')
      store.applyAutoLayout('TB')
      const compactState = useGraphStore.getState()
      const compactRoot = compactState.nodes.find((n) => n.id === 'root')!
      const compactChild = compactState.nodes.find((n) => n.id === 'child')!
      const compactDelta = compactChild.position.y - compactRoot.position.y

      store.setLayoutSpacingMode('large')
      store.applyAutoLayout('TB')
      const largeState = useGraphStore.getState()
      const largeRoot = largeState.nodes.find((n) => n.id === 'root')!
      const largeChild = largeState.nodes.find((n) => n.id === 'child')!
      const largeDelta = largeChild.position.y - largeRoot.position.y

      expect(largeDelta).toBeGreaterThan(compactDelta)
      expect(largeState.layoutSpacingMode).toBe('large')
    })

    it('« Disposer » centre le parent au-dessus de ses enfants', () => {
      addDialogueNode('parent', { x: 140, y: 0 })
      addDialogueNode('c1', { x: 0, y: 0 })
      addDialogueNode('c2', { x: 0, y: 0 })
      addDialogueNode('c3', { x: 0, y: 0 })
      const store = useGraphStore.getState()
      store.connectNodes('parent', 'c1', 0, 'choice')
      store.connectNodes('parent', 'c2', 1, 'choice')
      store.connectNodes('parent', 'c3', 2, 'choice')

      store.applyAutoLayout('TB')

      const state = useGraphStore.getState()
      const parent = state.nodes.find((n) => n.id === 'parent')!
      const childXs = ['c1', 'c2', 'c3'].map(
        (id) => state.nodes.find((n) => n.id === id)!.position.x
      )
      expect(parent.position.x).toBeCloseTo((Math.min(...childXs) + Math.max(...childXs)) / 2, 0)
    })

    it('« Disposer » survit au déplacement suivant en mode document SoT', () => {
      addDialogueNode('root', { x: 0, y: 0 })
      addDialogueNode('leaf', { x: 0, y: 0 })
      useGraphStore.getState().connectNodes('root', 'leaf', 0, 'choice')
      useGraphStore.setState({
        document: {
          schemaVersion: '1.1.0',
          nodes: [
            { id: 'root', speaker: '', line: '', choices: [] },
            { id: 'leaf', speaker: '', line: '', choices: [] },
          ],
        },
        layout: { nodes: { root: { x: 0, y: 0 }, leaf: { x: 0, y: 0 } } },
      })

      useGraphStore.getState().applyAutoLayout('TB')
      const leafY = useGraphStore.getState().nodes.find((n) => n.id === 'leaf')!.position.y
      expect(leafY).toBeGreaterThan(0)

      useGraphStore.getState().updateNodePosition('root', { x: 500, y: 0 })

      expect(useGraphStore.getState().nodes.find((n) => n.id === 'leaf')!.position.y).toBe(leafY)
    })
  })
})
