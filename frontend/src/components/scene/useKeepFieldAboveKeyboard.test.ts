/**
 * Story 20.18 lot B (R7-B3) : remonter un champ au-dessus du clavier logiciel, du dépassement seul.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useGraphViewStore } from '../../store/graphViewStore'
import {
  KEYBOARD_CLEARANCE_PX,
  keepAboveKeyboard,
  keyboardShift,
  overflowBelowVisualViewport,
} from './useKeepFieldAboveKeyboard'

const original = window.visualViewport

function setViewport(value: { height: number; offsetTop: number } | undefined) {
  Object.defineProperty(window, 'visualViewport', { configurable: true, value })
}

function element(bottom: number, parent?: HTMLElement, top = bottom - 40) {
  const el = document.createElement('div')
  el.getBoundingClientRect = () => ({ top, bottom }) as DOMRect
  ;(parent ?? document.body).appendChild(el)
  return el
}

describe('useKeepFieldAboveKeyboard', () => {
  beforeEach(() => setViewport({ height: 400, offsetTop: 0 }))
  afterEach(() => {
    setViewport(original ?? undefined)
    useGraphViewStore.getState().registerReactFlowInstance(null)
    document.body.innerHTML = ''
  })

  it('dépassement = bas du champ + air − bas du viewport visible (décalage compris)', () => {
    expect(overflowBelowVisualViewport(element(380))).toBe(0)
    expect(overflowBelowVisualViewport(element(500))).toBe(100 + KEYBOARD_CLEARANCE_PX)
    setViewport({ height: 400, offsetTop: 150 })
    expect(overflowBelowVisualViewport(element(500))).toBe(0)
  })

  it('sans visualViewport : rien', () => {
    setViewport(undefined)
    const field = element(900)
    expect(overflowBelowVisualViewport(field)).toBe(0)
    expect(keepAboveKeyboard(field)).toBe(false)
  })

  it('dans le canvas : la vue se décale du dépassement, zoom inchangé', () => {
    const setViewportSpy = vi.fn()
    useGraphViewStore.getState().registerReactFlowInstance({
      getViewport: () => ({ x: 10, y: 20, zoom: 0.8 }),
      setViewport: setViewportSpy,
    } as never)
    const canvas = document.createElement('div')
    canvas.className = 'react-flow'
    document.body.appendChild(canvas)
    expect(keepAboveKeyboard(element(450, canvas))).toBe(true)
    expect(setViewportSpy).toHaveBeenCalledWith({ x: 10, y: 20 - 59, zoom: 0.8 })
  })

  it('champ plus haut que la zone visible : son haut s’arrête sous le haut visible, air compris', () => {
    // 400 px visibles ; champ de 120 à 700 : il dépasse de 309, mais ne peut monter que de 111.
    const tall = element(700, undefined, 120)
    expect(overflowBelowVisualViewport(tall)).toBe(309)
    expect(keyboardShift(tall)).toBe(120 - KEYBOARD_CLEARANCE_PX)
    const scroller = document.createElement('div')
    scroller.style.overflowY = 'auto'
    Object.defineProperty(scroller, 'scrollHeight', { configurable: true, value: 2000 })
    Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 400 })
    document.body.appendChild(scroller)
    expect(keepAboveKeyboard(element(700, scroller, 120))).toBe(true)
    expect(scroller.scrollTop).toBe(111)
    // Haut déjà au ras du haut visible : rien ne bouge.
    expect(keyboardShift(element(900, undefined, 5))).toBe(0)
  })

  it('tout se voit : ni défilement ni décalage', () => {
    const setViewportSpy = vi.fn()
    useGraphViewStore.getState().registerReactFlowInstance({
      getViewport: () => ({ x: 0, y: 0, zoom: 1 }),
      setViewport: setViewportSpy,
    } as never)
    const canvas = document.createElement('div')
    canvas.className = 'react-flow'
    document.body.appendChild(canvas)
    expect(keepAboveKeyboard(element(200, canvas))).toBe(false)
    expect(setViewportSpy).not.toHaveBeenCalled()
  })
})
