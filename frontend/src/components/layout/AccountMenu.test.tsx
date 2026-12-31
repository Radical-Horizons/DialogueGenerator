/** Menu du compte au clavier : entrées, flèches, ÉCHAP, focus rendu à la pastille. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { useAuthStore } from '../../store/authStore'
import { AccountMenu } from './AccountMenu'

const logout = vi.fn()

beforeEach(() => {
  logout.mockReset().mockResolvedValue(undefined)
  useAuthStore.setState({
    user: { id: '1', username: 'marc', role: 'admin', is_active: true } as never,
    isAuthenticated: true,
    logout,
  })
})

const trigger = () => screen.getByRole('button', { name: 'Menu utilisateur marc' })
const menu = () => screen.queryByRole('menu', { name: 'Compte' })

function setup() {
  render(
    <MemoryRouter>
      <button type="button">Ailleurs</button>
      <AccountMenu />
    </MemoryRouter>,
  )
  return userEvent.setup()
}

describe('AccountMenu', () => {
  it('ouvert au clavier : focus sur la première entrée, les flèches tournent, Début et Fin', async () => {
    const user = setup()
    trigger().focus()
    await user.keyboard('{ArrowDown}')

    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Administration',
      'Changer mon mot de passe',
      'Déconnexion',
    ])
    expect(document.activeElement).toHaveTextContent('Administration')
    await user.keyboard('{ArrowDown}')
    expect(document.activeElement).toHaveTextContent('Changer mon mot de passe')
    await user.keyboard('{End}')
    expect(document.activeElement).toHaveTextContent('Déconnexion')
    await user.keyboard('{ArrowDown}')
    expect(document.activeElement).toHaveTextContent('Administration')
    await user.keyboard('{ArrowUp}')
    expect(document.activeElement).toHaveTextContent('Déconnexion')
    await user.keyboard('{Home}')
    expect(document.activeElement).toHaveTextContent('Administration')
  })

  it('ÉCHAP ferme le menu, rend le focus à la pastille et ne va pas plus loin', async () => {
    const user = setup()
    const pageKeys = vi.fn()
    window.addEventListener('keydown', pageKeys)
    await user.click(trigger())
    await user.keyboard('{Escape}')
    window.removeEventListener('keydown', pageKeys)

    expect(menu()).toBeNull()
    expect(trigger()).toHaveFocus()
    expect(trigger()).toHaveAttribute('aria-expanded', 'false')
    expect(pageKeys).not.toHaveBeenCalled()
  })

  it('un appui ailleurs ferme le menu sans reprendre le focus', async () => {
    const user = setup()
    await user.click(trigger())
    await user.click(screen.getByRole('button', { name: 'Ailleurs' }))

    expect(menu()).toBeNull()
    expect(screen.getByRole('button', { name: 'Ailleurs' })).toHaveFocus()
  })

  it('une entrée choisie ferme le menu et agit', async () => {
    const user = setup()
    await user.click(trigger())
    await user.click(screen.getByRole('menuitem', { name: 'Déconnexion' }))

    expect(menu()).toBeNull()
    expect(logout).toHaveBeenCalledTimes(1)
  })

  it('fermé, il n’écoute pas la page', () => {
    const add = vi.spyOn(document, 'addEventListener')
    setup()
    const heard = () => add.mock.calls.filter(([type]) => type === 'pointerdown' || type === 'mousedown')

    expect(heard()).toHaveLength(0)
    fireEvent.click(trigger())
    expect(heard().map(([type]) => type)).toEqual(['pointerdown'])
    add.mockRestore()
  })

  it('Administration : pour l’administrateur seulement', async () => {
    useAuthStore.setState({ user: { id: '1', username: 'marc', role: 'writer', is_active: true } as never })
    const user = setup()
    await user.click(trigger())
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Changer mon mot de passe',
      'Déconnexion',
    ])
  })

  it('invité : « Connexion », sauf sur l’écran de connexion', () => {
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true } as never })
    const { unmount } = render(<MemoryRouter initialEntries={['/scene']}><AccountMenu /></MemoryRouter>)
    expect(screen.getByRole('button', { name: 'Connexion' })).toBeInTheDocument()
    unmount()
    render(<MemoryRouter initialEntries={['/login']}><AccountMenu /></MemoryRouter>)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('aucun bouton n’enverrait un formulaire', async () => {
    const user = setup()
    await user.click(trigger())
    for (const button of [trigger(), ...screen.getAllByRole('menuitem')]) expect(button).toHaveAttribute('type', 'button')
  })
})
