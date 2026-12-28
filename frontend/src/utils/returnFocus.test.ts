import { afterEach, describe, expect, it, vi } from 'vitest'
import { registerFocusFallback, returnFocus } from './returnFocus'

const settle = () => new Promise<void>((resolve) => queueMicrotask(resolve))
function add<K extends keyof HTMLElementTagNameMap>(tag: K, attributes: Record<string, string> = {}) {
  const element = document.createElement(tag)
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value)
  return document.body.appendChild(element)
}

afterEach(() => {
  document.body.replaceChildren()
})

describe('returnFocus', () => {
  it('rend le focus à l’ouvreur encore là', async () => {
    add('h1')
    const opener = add('button')
    returnFocus(opener)
    await settle()
    expect(opener).toHaveFocus()
  })

  it('ouvreur disparu : la fenêtre restée ouverte dessous passe avant l’écran et le titre', async () => {
    add('h1')
    const window = add('div', { 'aria-modal': 'true' })
    const inside = window.appendChild(document.createElement('button'))
    const screen = vi.fn(() => true)
    const unregister = registerFocusFallback(screen)
    returnFocus(null)
    await settle()
    expect(inside).toHaveFocus()
    expect(screen).not.toHaveBeenCalled()
    unregister()
  })

  it('sinon le repli de l’écran, sinon le titre de la page', async () => {
    const title = add('h1')
    const card = add('button')
    const unregister = registerFocusFallback(() => (card.focus(), true))
    returnFocus(null)
    await settle()
    expect(card).toHaveFocus()
    card.blur()
    unregister()
    returnFocus(null)
    await settle()
    expect(title).toHaveFocus()
  })

  it('sans titre (mode Focus) : le contenu', async () => {
    const main = add('main')
    returnFocus(null)
    await settle()
    expect(main).toHaveFocus()
  })

  it('ne reprend pas un focus posé entre-temps', async () => {
    add('h1')
    const field = add('input')
    returnFocus(null)
    field.focus()
    await settle()
    expect(field).toHaveFocus()
  })
})
