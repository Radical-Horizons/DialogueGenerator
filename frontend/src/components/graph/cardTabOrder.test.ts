/** Story 18.9, lot B : TAB entre cartes dans l'ordre du flux, carte amenée en vue, sortie et entrée. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'
import { testBarIdOf } from '../../utils/textCardGraph'
import { entryCardId, flowOrderedCardIds, moveFocusFromCard, pageNeighbourOfCards } from './cardTabOrder'

interface FakeNode {
  id: string
  className?: string
  hidden?: boolean
  position: { x: number; y: number }
  width?: number
  height?: number
}

const cardNode = (id: string, x: number, y: number): FakeNode => ({
  id,
  className: 'dg-text-card',
  position: { x, y },
  width: 360,
  height: 200,
})

let nodes: FakeNode[]
let edges: Array<{ id: string; source: string; target: string }>
let viewport: { x: number; y: number; zoom: number }
const setCenter = vi.fn()
let frames: FrameRequestCallback[]

const runFrame = () => {
  const pending = frames
  frames = []
  pending.forEach((callback) => callback(0))
}

function buildPage(renderedCards: string[]) {
  document.body.innerHTML = `
    <button id="before">avant</button>
    <div id="canvas">
      <svg class="react-flow__edges"><g tabindex="0" id="edge"></g></svg>
      <div class="react-flow__edgelabel-renderer"><button id="gutter">→ LOIN</button></div>
      <div class="react-flow__nodes">
        ${renderedCards
          .map((id) => `<div class="react-flow__node dg-text-card" tabindex="0" data-id="${id}"></div>`)
          .join('')}
      </div>
      <button id="disabled" disabled>x</button>
      <button id="untabbable" tabindex="-1">x</button>
      <div hidden><button id="hidden">x</button></div>
      <button id="after">après</button>
    </div>`
  const canvas = document.getElementById('canvas') as HTMLElement
  Object.defineProperty(canvas, 'clientWidth', { value: 1000, configurable: true })
  Object.defineProperty(canvas, 'clientHeight', { value: 600, configurable: true })
  useGraphViewStore.getState().registerCanvasElement(canvas)
}

const cardEl = (id: string) => document.querySelector(`[data-id="${id}"]`) as HTMLElement
const addCard = (id: string) => {
  const element = document.createElement('div')
  element.className = 'react-flow__node dg-text-card'
  element.tabIndex = 0
  element.setAttribute('data-id', id)
  document.querySelector('.react-flow__nodes')!.appendChild(element)
  return element
}

describe('cardTabOrder (story 18.9, lot B)', () => {
  beforeEach(() => {
    frames = []
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frames.push(callback)
      return frames.length
    })
    setCenter.mockReset()
    viewport = { x: 0, y: 0, zoom: 1 }
    // START → a (haut), b (bas) ; a → c. Une carte filtrée et un cadre ne comptent pas.
    nodes = [
      cardNode('b', 500, 300),
      cardNode('START', 0, 0),
      cardNode('c', 1000, 0),
      cardNode('a', 500, 0),
      { ...cardNode('filtered', 500, 100), hidden: true },
      { id: 'unreached-frame:x', className: 'dg-unreached-frame', position: { x: 0, y: 900 } },
    ]
    edges = [
      { id: 'e1', source: 'START', target: 'a' },
      { id: 'e2', source: 'START', target: 'b' },
      { id: 'e3', source: 'a', target: 'c' },
    ]
    useGraphViewStore.getState().registerReactFlowInstance({
      getNodes: () => nodes,
      getEdges: () => edges,
      getNode: (id: string) => nodes.find((node) => node.id === id),
      getViewport: () => viewport,
      setCenter,
    } as never)
    useGraphStore.setState({ layout: null, selectedNodeId: null, selectedNodeIds: [], nodes: [] })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    useGraphViewStore.getState().registerReactFlowInstance(null)
    useGraphViewStore.getState().registerCanvasElement(null)
    document.body.innerHTML = ''
  })

  it('ordre du flux des cartes dessinées seulement ; « De haut en bas » range le rang par abscisse', () => {
    expect(flowOrderedCardIds()).toEqual(['START', 'a', 'b', 'c'])
    nodes = [cardNode('START', 0, 0), cardNode('a', 400, 300), cardNode('b', -400, 300)]
    useGraphStore.setState({ layout: { nodesLRDirection: 'TB' } as never })
    expect(flowOrderedCardIds()).toEqual(['START', 'b', 'a'])
  })

  it('TAB : carte suivante du flux, focalisée sans rien sélectionner ; entière dans la vue, la vue ne bouge pas', () => {
    buildPage(['START', 'b', 'a', 'c'])
    cardEl('START').focus()
    expect(moveFocusFromCard('START', false)).toBe(true)
    expect(cardEl('a')).toHaveFocus()
    expect(setCenter).not.toHaveBeenCalled()
    expect(useGraphStore.getState().selectedNodeIds).toEqual([])
    expect(moveFocusFromCard('a', true)).toBe(true)
    expect(cardEl('START')).toHaveFocus()
  })

  it('carte hors de la vue : vue centrée sur elle au même zoom, focus posé une fois la carte rendue', () => {
    buildPage(['START', 'a', 'b'])
    viewport = { x: 0, y: 0, zoom: 0.5 }
    cardEl('b').focus()
    nodes = nodes.map((node) => (node.id === 'c' ? { ...node, position: { x: 3000, y: 0 } } : node))
    // Dans le flux, après « b » vient « c », pas encore dans le DOM.
    expect(moveFocusFromCard('b', false)).toBe(true)
    expect(setCenter).toHaveBeenCalledTimes(1)
    expect(setCenter.mock.calls[0]).toEqual([3180, 100, { zoom: 0.5, duration: 0 }])
    expect(cardEl('b')).toHaveFocus()
    runFrame()
    const c = addCard('c')
    runFrame()
    expect(c).toHaveFocus()
  })

  it('le focus porté ailleurs entre-temps n’est pas repris', () => {
    buildPage(['START', 'a', 'b'])
    cardEl('b').focus()
    nodes = nodes.map((node) => (node.id === 'c' ? { ...node, position: { x: 3000, y: 0 } } : node))
    moveFocusFromCard('b', false)
    ;(document.getElementById('before') as HTMLElement).focus()
    addCard('c')
    runFrame()
    expect(document.getElementById('before')).toHaveFocus()
  })

  it('après la dernière carte : premier élément focalisable de la page hors des couches du canvas ; avant la première : le précédent', () => {
    buildPage(['START', 'a', 'b', 'c'])
    expect(pageNeighbourOfCards(false)?.id).toBe('after')
    expect(pageNeighbourOfCards(true)?.id).toBe('before')
    cardEl('c').focus()
    expect(moveFocusFromCard('c', false)).toBe(true)
    expect(document.getElementById('after')).toHaveFocus()
    cardEl('START').focus()
    expect(moveFocusFromCard('START', true)).toBe(true)
    expect(document.getElementById('before')).toHaveFocus()
  })

  it('sans instance React Flow : rien n’est pris, le TAB natif s’applique', () => {
    useGraphViewStore.getState().registerReactFlowInstance(null)
    buildPage(['START'])
    expect(moveFocusFromCard('START', false)).toBe(false)
  })

  it('carte d’entrée : dernière focalisée, sinon sélectionnée, sinon ouverture (en avançant) ou dernière du flux', () => {
    expect(entryCardId('b', false)).toBe('b')
    expect(entryCardId('gone', false)).toBe('START')
    expect(entryCardId(null, true)).toBe('c')
    useGraphStore.setState({ selectedNodeId: 'a', selectedNodeIds: ['a'] })
    expect(entryCardId(null, false)).toBe('a')
    expect(entryCardId('c', true)).toBe('c')
  })

  it('barre de test sélectionnée : la carte d’entrée est la carte de sa réponse', () => {
    useGraphStore.setState({
      nodes: [
        { id: 'a', type: 'dialogueNode', position: { x: 500, y: 0 }, data: { choices: [{ text: 'Forcer', test: 'Force:12' }] } },
        { id: testBarIdOf('a', 0), type: 'testNode', position: { x: 500, y: 200 }, data: {} },
      ] as never,
      selectedNodeId: testBarIdOf('a', 0),
      selectedNodeIds: [testBarIdOf('a', 0)],
    })
    expect(entryCardId(null, false)).toBe('a')
  })
})
