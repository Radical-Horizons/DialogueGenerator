import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import type { ReactFlowInstance } from 'reactflow'
import { useGraphViewStore } from './graphViewStore'
import { useGraphStore } from './graphStore'
import { useUiLayoutStore } from './uiLayoutStore'
import { enterCreatedTextCard, enterTextCard } from '../components/graph/enterTextCard'

describe('graphViewStore — demande d’édition directe d’un nœud', () => {
  beforeEach(() => {
    useGraphViewStore.getState().clearNodeEditRequest()
  })

  it('pose puis efface la demande', () => {
    expect(useGraphViewStore.getState().nodeEditRequest).toBeNull()

    useGraphViewStore.getState().requestNodeEdit('manual-1')
    expect(useGraphViewStore.getState().nodeEditRequest).toBe('manual-1')

    useGraphViewStore.getState().clearNodeEditRequest()
    expect(useGraphViewStore.getState().nodeEditRequest).toBeNull()
  })

  it('une nouvelle demande remplace la précédente', () => {
    useGraphViewStore.getState().requestNodeEdit('manual-1')
    useGraphViewStore.getState().requestNodeEdit('manual-2')

    expect(useGraphViewStore.getState().nodeEditRequest).toBe('manual-2')
  })
})

describe('entrer dans une carte de la scène (story 18.9)', () => {
  const instance = (zoom: number) =>
    ({
      getViewport: () => ({ x: 0, y: 0, zoom }),
      getNode: () => ({ id: 'n1', position: { x: 100, y: 200 }, positionAbsolute: { x: 100, y: 200 }, width: 360, height: 140 }),
      setCenter: vi.fn(),
    }) as unknown as ReactFlowInstance

  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({
      nodes: [
        { id: 'n1', type: 'dialogueNode', position: { x: 100, y: 200 }, data: { line: '' } },
        { id: 'n2', type: 'dialogueNode', position: { x: 600, y: 200 }, data: { line: '' } },
      ],
      selectedNodeId: 'n2',
      selectedNodeIds: ['n2', 'n1'],
    })
    useGraphViewStore.getState().clearNodeEditRequest()
    useUiLayoutStore.setState({ textCards: true })
  })

  afterEach(() => {
    useGraphViewStore.getState().registerReactFlowInstance(null)
    useUiLayoutStore.setState({ textCards: false })
  })

  it('sous 75 % : vue à 100 % centrée sur la carte, carte seule sélectionnée, demande d’édition posée', () => {
    const flow = instance(0.5)
    useGraphViewStore.getState().registerReactFlowInstance(flow)
    enterTextCard('n1', true)
    expect(useGraphStore.getState().selectedNodeIds).toEqual(['n1'])
    expect(flow.setCenter).toHaveBeenCalledWith(280, 270, { zoom: 1, duration: 0 })
    expect(useGraphViewStore.getState().nodeEditRequest).toBe('n1')
  })

  it('au palier « écrire », carte dans la vue : la vue ne bouge pas ; sans écriture, rien ne s’ouvre', () => {
    const flow = instance(1)
    useGraphViewStore.getState().registerReactFlowInstance(flow)
    const pane = document.createElement('div')
    Object.defineProperty(pane, 'clientWidth', { value: 1200 })
    Object.defineProperty(pane, 'clientHeight', { value: 800 })
    useGraphViewStore.getState().registerCanvasElement(pane)
    enterTextCard('n1', false)
    expect(flow.setCenter).not.toHaveBeenCalled()
    expect(useGraphStore.getState().selectedNodeIds).toEqual(['n1'])
    expect(useGraphViewStore.getState().nodeEditRequest).toBeNull()
    useGraphViewStore.getState().registerCanvasElement(null)
  })

  it('au palier « écrire », carte coupée par le bord de la vue : elle y est centrée, zoom gardé (création près du bord)', () => {
    const flow = instance(1)
    useGraphViewStore.getState().registerReactFlowInstance(flow)
    const pane = document.createElement('div')
    Object.defineProperty(pane, 'clientWidth', { value: 400 })
    Object.defineProperty(pane, 'clientHeight', { value: 800 })
    useGraphViewStore.getState().registerCanvasElement(pane)
    enterTextCard('n1', true)
    expect(flow.setCenter).toHaveBeenCalledWith(280, 270, { zoom: 1, duration: 0 })
    useGraphViewStore.getState().registerCanvasElement(null)
  })

  it('carte plus haute que la vue : son haut vient en haut de la vue, pas son centre', () => {
    const flow = instance(0.5)
    useGraphViewStore.getState().registerReactFlowInstance(flow)
    const pane = document.createElement('div')
    Object.defineProperty(pane, 'clientWidth', { value: 1200 })
    Object.defineProperty(pane, 'clientHeight', { value: 100 })
    useGraphViewStore.getState().registerCanvasElement(pane)
    enterTextCard('n1', true)
    // haut de la carte (200) + demi-vue (50) − marge (20), à 100 %.
    expect(flow.setCenter).toHaveBeenCalledWith(280, 230, { zoom: 1, duration: 0 })
    useGraphViewStore.getState().registerCanvasElement(null)
  })

  it('invité sous 75 % : la carte se sélectionne, la vue ne bouge pas', () => {
    const flow = instance(0.5)
    useGraphViewStore.getState().registerReactFlowInstance(flow)
    enterTextCard('n1', false)
    expect(useGraphStore.getState().selectedNodeIds).toEqual(['n1'])
    expect(flow.setCenter).not.toHaveBeenCalled()
    expect(useGraphViewStore.getState().nodeEditRequest).toBeNull()
  })

  it('création hors scène : rien, l’appelant garde son comportement', () => {
    useUiLayoutStore.setState({ textCards: false })
    expect(enterCreatedTextCard('n1')).toBe(false)
    expect(useGraphStore.getState().selectedNodeIds).toEqual(['n2', 'n1'])
    expect(useGraphViewStore.getState().nodeEditRequest).toBeNull()
  })

  it('création en scène : carte seule sélectionnée, demande d’édition pour sa réplique', () => {
    expect(enterCreatedTextCard('n1')).toBe(true)
    expect(useGraphStore.getState().selectedNodeIds).toEqual(['n1'])
    expect(useGraphViewStore.getState().nodeEditRequest).toBe('n1')
  })
})
