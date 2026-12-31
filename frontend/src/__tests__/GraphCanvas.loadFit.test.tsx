/**
 * Story 18.6 (lot B) : un ajustement automatique différé (chargement, `pendingFitView` après la
 * mesure des nœuds) ne se joue plus une fois la vue déplacée par autre chose que lui, ni après un
 * recentrage servi pour ce document. Vécu : la scène tout juste ouverte, l'auteur zoome à 100 %
 * et tape dans une carte ; le `pendingFitView` repassait la vue au palier « lire » et démontait
 * le champ (« Et son fourreau. » enregistré « Et son four »).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { render, act } from '@testing-library/react'
import { ReactFlowProvider } from 'reactflow'
import type { Node, Viewport } from 'reactflow'
import { GraphCanvas } from '../components/graph/GraphCanvas'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'
import { writeLastReply } from '../utils/lastReply'

const FITTED: Viewport = { x: 40, y: 30, zoom: 0.4 }
let viewport: Viewport = { x: 0, y: 120, zoom: 1 }

const fitViewSpy = vi.fn<(options?: { nodes?: unknown[] }) => boolean>(() => true)
/** Cadrage d'ensemble, celui que la garde doit retenir. Comme React Flow, il s'applique au tour suivant. */
const frameSpy = vi.fn<(...args: unknown[]) => Viewport>(() => {
  setTimeout(() => {
    viewport = { ...FITTED }
  })
  return FITTED
})

/** AJUSTER, animé : la vue n'a pas encore bougé quand l'ouverture vérifie sa garde. */
const wholeSpy = vi.fn<(...args: unknown[]) => Viewport>(() => FITTED)

vi.mock('reactflow', async (importOriginal) => {
  const mod = await importOriginal<typeof import('reactflow')>()
  return {
    ...mod,
    useReactFlow: () => ({
      ...mod.useReactFlow(),
      fitView: fitViewSpy,
      getViewport: () => viewport,
    }),
  }
})

vi.mock('../utils/frameWholeGraph', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/frameWholeGraph')>()),
  frameOpening: (...args: unknown[]) => frameSpy(...args),
  frameWholeGraph: (...args: unknown[]) => wholeSpy(...args),
}))

vi.mock('../api/graph', () => ({
  getNodePrompt: vi.fn(),
  generateNode: vi.fn(),
  validateGraph: vi.fn(),
}))

function dialogueNode(id: string, x: number): Node {
  return { id, type: 'dialogueNode', position: { x, y: 0 }, data: { id, speaker: 'A', line: `Réplique ${id}` } }
}

function renderCanvas() {
  return render(React.createElement(ReactFlowProvider, null, React.createElement(GraphCanvas)))
}

/** Par défaut, après le dernier recadrage de l'ouverture. */
async function settle(ms = 800) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms))
  })
}

const wholeGraphFits = () => frameSpy.mock.calls.length

describe('GraphCanvas — garde des ajustements automatiques', () => {
  beforeEach(() => {
    localStorage.clear()
    viewport = { x: 0, y: 120, zoom: 1 }
    useGraphStore.getState().resetGraph()
    useGraphViewStore.getState().clearFocus()
    useGraphViewStore.getState().clearFitView()
    useGraphStore.getState().addNode(dialogueNode('n1', 0))
    useGraphStore.getState().addNode(dialogueNode('n2', 900))
    useGraphStore.setState({ documentId: 'scene.json', isLoading: false })
    fitViewSpy.mockClear()
    frameSpy.mockClear()
    wholeSpy.mockClear()
    useGraphViewStore.getState().clearWholeGraphRequest()
  })

  it('ajuste la vue au chargement, puis après la mesure des nœuds si rien n’a bougé', async () => {
    renderCanvas()
    await settle()
    expect(wholeGraphFits()).toBeGreaterThan(0)

    const before = wholeGraphFits()
    await act(async () => useGraphViewStore.getState().requestFitView())
    await settle()
    expect(wholeGraphFits()).toBeGreaterThan(before)
  })

  it('ouverture : recadre plusieurs fois, la hauteur des cartes suit le zoom posé', async () => {
    renderCanvas()
    await settle()
    expect(wholeGraphFits()).toBeGreaterThanOrEqual(4)
    const settled = wholeGraphFits()
    await settle(300)
    expect(wholeGraphFits()).toBe(settled)
  })

  it('zoom à 100 % puis mesure des nœuds : la vue reste à 100 %', async () => {
    renderCanvas()
    await settle()
    const before = wholeGraphFits()

    viewport = { x: -300, y: 80, zoom: 1 }
    await act(async () => useGraphViewStore.getState().requestFitView())
    await settle()

    expect(wholeGraphFits()).toBe(before)
    expect(viewport).toEqual({ x: -300, y: 80, zoom: 1 })
  })

  it('zoom posé avant le tout premier ajustement : la mesure des nœuds ne le reprend pas', async () => {
    renderCanvas()
    viewport = { x: -300, y: 80, zoom: 1 }
    await act(async () => useGraphViewStore.getState().requestFitView())
    await settle()

    expect(wholeGraphFits()).toBe(0)
    expect(viewport).toEqual({ x: -300, y: 80, zoom: 1 })
  })

  it('CTRL+0 pendant l’ouverture : la scène entière reste, l’ouverture ne revient pas sur une carte', async () => {
    renderCanvas()
    await act(async () => useGraphViewStore.getState().requestWholeGraph())
    const before = wholeGraphFits()
    await settle()
    expect(wholeSpy).toHaveBeenCalled()
    expect(wholeGraphFits()).toBe(before)
  })

  it('régression : recentrage puis dimensions mesurées → pas d’ajustement d’ensemble', async () => {
    renderCanvas()
    await settle()
    const before = wholeGraphFits()

    await act(async () => useGraphViewStore.getState().focusNode('n2'))
    // Le recentrage n'a pas encore bougé la vue (délai de 100 ms) quand la mesure arrive.
    await act(async () => useGraphViewStore.getState().requestFitView())
    await settle()

    expect(wholeGraphFits()).toBe(before)
    expect(fitViewSpy.mock.calls.some(([options]) => options?.nodes?.length === 1)).toBe(true)
  })

  it('un autre document remet la garde à zéro', async () => {
    renderCanvas()
    await settle()
    viewport = { x: -300, y: 80, zoom: 1 }

    await act(async () => useGraphStore.setState({ documentId: 'autre.json' }))
    await settle()
    expect(viewport).toEqual(FITTED)
  })

  it('ouvre sur la dernière réplique travaillée, sinon sur la première', async () => {
    writeLastReply('scene.json', 'n2')
    renderCanvas()
    await settle()
    expect(frameSpy.mock.calls.at(-1)?.[2]).toBe('n2')

    await act(async () => useGraphStore.setState({ documentId: 'autre.json' }))
    await settle()
    expect(frameSpy.mock.calls.at(-1)?.[2]).toBe('n1')
  })
})
