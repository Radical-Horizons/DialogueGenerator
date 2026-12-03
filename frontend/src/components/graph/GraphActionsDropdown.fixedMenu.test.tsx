/**
 * Story 20.5, lot D — menu « Actions ▾ » en position fixe (barre de vue qui défile) :
 * calé sous le bouton, tenu dans la fenêtre, fermé au défilement et au redimensionnement.
 */
import { createRef } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { GraphActionsDropdown } from './GraphActionsDropdown'

function renderMenu(setShowActionsDropdown = vi.fn()) {
  render(
    <GraphActionsDropdown
      canEditGraph
      isNarrow={false}
      graphChromeTouch={{}}
      buttonPadding="0"
      buttonFontSizeRem={1}
      groupGapRem={1}
      actionsDropdownRef={createRef<HTMLDivElement>()}
      showActionsDropdown
      setShowActionsDropdown={setShowActionsDropdown}
      renderMenuItems={() => <button type="button">Export Unity</button>}
      fixedMenu
    />,
  )
  return setShowActionsDropdown
}

describe('GraphActionsDropdown — fixedMenu (20.5, lot D)', () => {
  const innerWidth = window.innerWidth
  afterEach(() => {
    vi.restoreAllMocks()
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: innerWidth })
  })

  function mockButtonRect(left: number, right: number, bottom: number) {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      left,
      right,
      top: bottom - 26,
      bottom,
      width: right - left,
      height: 26,
      x: left,
      y: bottom - 26,
      toJSON: () => ({}),
    } as DOMRect)
  }

  it('calé sous le bouton, bord droit sur le sien', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1440 })
    mockButtonRect(500, 580, 120)
    renderMenu()
    expect(screen.getByRole('menu')).toHaveStyle({ position: 'fixed', top: '124px', right: '860px' })
  })

  it('bouton trop à gauche pour 220 px : le menu reste dans la fenêtre', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 375 })
    mockButtonRect(100, 150, 180)
    renderMenu()
    // 375 − 220 − 9 = 146 : au-delà, le menu sortirait à gauche.
    expect(screen.getByRole('menu')).toHaveStyle({ top: '184px', right: '146px' })
  })

  it('défilement ou redimensionnement : le menu se ferme ; défiler dans le menu, non', () => {
    mockButtonRect(500, 580, 120)
    const setShow = renderMenu()
    fireEvent.scroll(screen.getByRole('menu'))
    expect(setShow).not.toHaveBeenCalled()
    fireEvent.scroll(document.body)
    expect(setShow).toHaveBeenCalledWith(false)
    setShow.mockClear()
    fireEvent(window, new Event('resize'))
    expect(setShow).toHaveBeenCalledWith(false)
  })
})
