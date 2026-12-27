import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createPortal } from 'react-dom'
import { describe, expect, it, vi } from 'vitest'
import { InactiveAction } from '../../shared/InactiveAction'
import { IconNames } from './IconNames'

const bubble = () => screen.queryByTestId('icon-name')

/** `pointerover` de jsdom : sans `pointerType`, posé à la main. */
function hover(target: Element, init: { pointerType?: string; buttons?: number } = {}) {
  const event = new MouseEvent('pointerover', { bubbles: true, buttons: init.buttons ?? 0 })
  Object.defineProperty(event, 'pointerType', { value: init.pointerType ?? 'mouse' })
  act(() => void target.dispatchEvent(event))
}

function setup(onClick = vi.fn()) {
  render(
    <>
      <IconNames />
      <button type="button" aria-label="Fermer" onClick={onClick}>
        <span aria-hidden="true">×</span>
      </button>
      <button type="button">Exporter</button>
      {createPortal(
        <button type="button" aria-label="Nouvelle scène" aria-keyshortcuts="Alt+N">
          +
        </button>,
        document.body,
      )}
      <InactiveAction reason="Rien à annuler.">
        <button type="button" aria-label="Annuler">
          ↶
        </button>
      </InactiveAction>
    </>,
  )
}

describe('IconNames', () => {
  it('au survol : le nom, sa touche, et rien pour un bouton qui a un mot', () => {
    setup()
    hover(screen.getByText('×'))
    expect(bubble()).toHaveTextContent(/^Fermer$/)
    hover(screen.getByRole('button', { name: 'Nouvelle scène' }))
    expect(bubble()).toHaveTextContent('Nouvelle scène · ALT+N')
    hover(screen.getByRole('button', { name: 'Exporter' }))
    expect(bubble()).toBeNull()
  })

  it('ni au doigt, ni pendant un glisser, ni en double de la raison d’une action inactive', () => {
    setup()
    hover(screen.getByText('×'), { pointerType: 'touch' })
    expect(bubble()).toBeNull()
    hover(screen.getByText('×'), { buttons: 1 })
    expect(bubble()).toBeNull()
    hover(screen.getByRole('button', { name: 'Annuler' }))
    expect(bubble()).toBeNull()
  })

  it('au focus du clavier, pas au clic', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()
    setup(onClick)
    await user.tab()
    expect(bubble()).toHaveTextContent('Fermer')
    await user.keyboard('{Enter}')
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(bubble()).toBeNull()
    fireEvent.pointerDown(screen.getByText('×'))
    act(() => screen.getByRole('button', { name: 'Nouvelle scène' }).focus())
    expect(bubble()).toBeNull()
  })

  it('ÉCHAP la ferme sans retenir la touche ; un défilement aussi', async () => {
    const user = userEvent.setup()
    const onEscape = vi.fn()
    document.addEventListener('keydown', onEscape)
    setup()
    await user.tab()
    expect(bubble()).not.toBeNull()
    onEscape.mockClear()
    await user.keyboard('{Escape}')
    expect(bubble()).toBeNull()
    expect(onEscape).toHaveBeenCalledTimes(1)
    document.removeEventListener('keydown', onEscape)

    hover(screen.getByText('×'))
    expect(bubble()).not.toBeNull()
    fireEvent.scroll(document.body)
    expect(bubble()).toBeNull()
  })
})
