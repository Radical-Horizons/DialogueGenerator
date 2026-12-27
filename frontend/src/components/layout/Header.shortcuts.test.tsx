/**
 * En-tête des pages hors scène (Usage, Admin, connexion) : le lien « Réglages » et les raccourcis
 * que l'en-tête annonce, CTRL+, et CTRL+K.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { Header } from './Header'
import { useAuthStore } from '../../store/authStore'
import { useCommandPaletteStore } from '../../store/commandPaletteStore'

vi.mock('../../store/authStore')
vi.mock('../auth/ChangePasswordModal', () => ({
  ChangePasswordModal: () => null,
}))

function signInAs(role: 'writer' | 'guest' | null) {
  vi.mocked(useAuthStore).mockReturnValue({
    user: role ? { id: 2, username: role, role, email: null } : null,
    isAuthenticated: role !== null,
    logout: vi.fn(),
  } as unknown as ReturnType<typeof useAuthStore>)
}

function LocationProbe() {
  const location = useLocation()
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>
}

function renderHeader(path = '/usage') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={path} element={<Header />} />
        <Route path="/reglages" element={<div>Écran Réglages</div>} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>,
  )
}

describe('Header — raccourcis annoncés', () => {
  beforeEach(() => {
    act(() => useCommandPaletteStore.getState().close())
    signInAs('writer')
  })

  it('CTRL+, : un écrivain arrive sur Réglages › Modèles et budget, comme par le lien', async () => {
    renderHeader()
    expect(screen.getByTestId('header-settings-link')).toHaveAttribute('href', '/reglages?section=modeles')

    fireEvent.keyDown(window, { key: ',', ctrlKey: true })
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/reglages?section=modeles'))
  })

  it('sur /login, un invité : ni lien Réglages ni CTRL+,', async () => {
    signInAs('guest')
    renderHeader('/login')
    expect(screen.queryByTestId('header-settings-link')).toBeNull()

    fireEvent.keyDown(window, { key: ',', ctrlKey: true })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/login$/)
  })

  it('CTRL+K ouvre la palette que l’en-tête annonce', () => {
    renderHeader()
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(useCommandPaletteStore.getState().isOpen).toBe(true)
  })

  it('sans session, ni lien Réglages ni CTRL+K', () => {
    signInAs(null)
    renderHeader()
    expect(screen.queryByTestId('header-settings-link')).toBeNull()
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(useCommandPaletteStore.getState().isOpen).toBe(false)
  })
})
