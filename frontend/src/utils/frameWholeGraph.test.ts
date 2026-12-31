import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Node, ReactFlowInstance, Viewport } from 'reactflow'
import { frameOpening, frameWholeGraph } from './frameWholeGraph'

const PANE = { width: 1000, height: 700 }
/** Barre de zoom et carte, dans le coin bas droit. */
const CORNER = { left: 700, top: 520, right: 980, bottom: 680 }

function canvasWithCorner(): HTMLElement {
  const canvas = document.createElement('div')
  const chrome = canvas.appendChild(document.createElement('div'))
  chrome.dataset.canvasCorner = ''
  Object.defineProperties(canvas, {
    clientWidth: { value: PANE.width },
    clientHeight: { value: PANE.height },
  })
  canvas.getBoundingClientRect = () => new DOMRect(0, 0, PANE.width, PANE.height)
  chrome.getBoundingClientRect = () =>
    new DOMRect(CORNER.left, CORNER.top, CORNER.right - CORNER.left, CORNER.bottom - CORNER.top)
  return canvas
}

const card = (id: string, x: number, y: number, size = { width: 300, height: 200 }) =>
  ({ id, position: { x, y }, positionAbsolute: { x, y }, data: {}, ...size }) as Node

function framed(nodes: Node[], canvas: HTMLElement | null = canvasWithCorner()) {
  const setViewport = vi.fn()
  frameWholeGraph({ getNodes: () => nodes, setViewport } as unknown as ReactFlowInstance, canvas)
  return setViewport.mock.calls[0]?.[0] as Viewport | undefined
}

const onScreen = (node: Node, { x, y, zoom }: Viewport) => ({
  left: node.position.x * zoom + x,
  top: node.position.y * zoom + y,
  right: (node.position.x + node.width!) * zoom + x,
  bottom: (node.position.y + node.height!) * zoom + y,
})

describe('frameWholeGraph', () => {
  afterEach(() => vi.restoreAllMocks())

  it.each([
    ['large', [card('a', 0, 0), card('b', 2400, 300)]],
    ['haut', [card('a', 0, 0), card('b', 200, 2400)]],
    ['compact', [card('a', 0, 0), card('b', 500, 0), card('c', 500, 400)]],
  ])('graphe %s : entier, et jamais sous la barre de zoom ni la carte', (_shape, nodes) => {
    const viewport = framed(nodes)!
    for (const box of nodes.map((node) => onScreen(node, viewport))) {
      expect(box.left).toBeGreaterThanOrEqual(0)
      // La rangée de sélection multiple, 46 px, se pose en haut du canvas.
      expect(box.top).toBeGreaterThanOrEqual(46)
      expect(box.right).toBeLessThanOrEqual(PANE.width)
      expect(box.bottom).toBeLessThanOrEqual(PANE.height)
      expect(box.right <= CORNER.left || box.bottom <= CORNER.top).toBe(true)
    }
  })

  it('attend le canvas et la mesure des cartes', () => {
    expect(framed([card('a', 0, 0)], null)).toBeUndefined()
    expect(framed([card('a', 0, 0), { ...card('b', 9, 9), width: undefined }])).toBeUndefined()
    expect(framed([])).toBeUndefined()
  })
})

describe('frameOpening', () => {
  const opened = (nodes: Node[], nodeId: string | null) => {
    const setViewport = vi.fn()
    frameOpening({ getNodes: () => nodes, setViewport } as unknown as ReactFlowInstance, canvasWithCorner(), nodeId)
    return setViewport.mock.calls[0]?.[0] as Viewport
  }
  const wide = [card('a', 0, 0), card('b', 9000, 4000), card('c', 18000, 0)]

  it('petite scène : entière, jamais agrandie au-delà de 100 %', () => {
    const viewport = opened([card('a', 0, 0)], 'a')
    expect(viewport.zoom).toBe(1)
    expect(onScreen(card('a', 0, 0), viewport).left).toBeGreaterThanOrEqual(0)
  })

  it('grande scène : la réplique demandée, à une taille où l’on écrit', () => {
    const viewport = opened(wide, 'b')
    expect(viewport.zoom).toBe(0.75)
    const box = onScreen(wide[1], viewport)
    expect((box.left + box.right) / 2).toBeCloseTo(PANE.width / 2)
    expect((box.top + box.bottom) / 2).toBeCloseTo(PANE.height / 2)
  })

  it('carte plus haute que le canvas : son haut, sous la rangée du haut', () => {
    const tall = card('b', 9000, 4000, { width: 300, height: 3000 })
    const viewport = opened([wide[0], tall, wide[2]], 'b')
    expect(onScreen(tall, viewport).top).toBe(46)
  })

  it('réplique disparue : la scène entière', () => {
    expect(opened(wide, 'supprimée').zoom).toBeLessThan(0.4)
  })
})
