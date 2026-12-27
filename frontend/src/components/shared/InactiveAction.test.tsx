/** Raison d'une action inactive (story 11.3) : au survol, au focus, au clic et au doigt, sans rien exécuter. */
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { InactiveAction } from './InactiveAction'

const REASON = "Sélectionner d'abord une réplique."

function setup(reason: string | null = REASON) {
  const run = vi.fn()
  const view = (current: string | null) => (
    <InactiveAction reason={current}>
      <button type="button" title="Générer la suite" onClick={run}>
        Générer
      </button>
    </InactiveAction>
  )
  const utils = render(view(reason))
  return { run, button: () => screen.getByRole('button'), setReason: (r: string | null) => utils.rerender(view(r)) }
}

describe('InactiveAction', () => {
  it('reste atteignable au clavier et décrit par sa raison', () => {
    const { button } = setup()
    expect(button()).toHaveAttribute('aria-disabled', 'true')
    expect(button()).not.toBeDisabled()
    expect(button()).toHaveAccessibleDescription(REASON)
    expect(button()).not.toHaveAttribute('title')
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('survol : la raison s’affiche, puis part avec le pointeur', () => {
    const { button } = setup()
    fireEvent.pointerEnter(button(), { pointerType: 'mouse' })
    expect(screen.getByRole('note')).toHaveTextContent(REASON)
    fireEvent.pointerLeave(button(), { pointerType: 'mouse' })
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('focus au clavier : la raison s’affiche ; ÉCHAP la ferme seule, le focus reste', () => {
    const { button } = setup()
    const below = vi.fn()
    document.addEventListener('keydown', below, true)
    fireEvent.keyDown(window, { key: 'Tab' })
    fireEvent.focus(button())
    button().focus()
    expect(screen.getByRole('note')).toHaveTextContent(REASON)
    below.mockClear()
    fireEvent.keyDown(button(), { key: 'Escape' })
    expect(screen.queryByRole('note')).toBeNull()
    expect(below).not.toHaveBeenCalled()
    expect(button()).toHaveFocus()
    document.removeEventListener('keydown', below, true)
  })

  it('clic ou toucher : la raison, et rien d’exécuté ; toucher ailleurs la ferme', () => {
    const { button, run } = setup()
    fireEvent.click(button())
    expect(run).not.toHaveBeenCalled()
    expect(screen.getByRole('note')).toHaveTextContent(REASON)
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('redevenue active : le même bouton, son focus et son geste', () => {
    const { button, run, setReason } = setup()
    const before = button()
    before.focus()
    setReason(null)
    expect(button()).toBe(before)
    expect(button()).toHaveFocus()
    expect(button()).not.toHaveAttribute('aria-disabled')
    fireEvent.click(button())
    expect(run).toHaveBeenCalledOnce()
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('case à cocher et liste : leur valeur ne change pas', () => {
    const change = vi.fn()
    render(
      <>
        <InactiveAction reason={REASON}>
          <input type="checkbox" checked={false} onChange={change} />
        </InactiveAction>
        <InactiveAction reason={REASON}>
          <select value="a" onChange={change}>
            <option value="a">A</option>
            <option value="b">B</option>
          </select>
        </InactiveAction>
      </>,
    )
    fireEvent.click(screen.getByRole('checkbox'))
    expect(screen.getByRole('checkbox')).not.toBeChecked()
    expect(fireEvent.keyDown(screen.getByRole('combobox'), { key: 'ArrowDown' })).toBe(false)
    expect(fireEvent.mouseDown(screen.getByRole('combobox'))).toBe(false)
    expect(change).not.toHaveBeenCalled()
  })
})
