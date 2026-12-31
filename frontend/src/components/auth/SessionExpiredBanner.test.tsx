/** Session expirée en plein travail : le bandeau mène au formulaire, qui ramène à l'adresse quittée. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import * as authAPI from '../../api/auth'
import { resetAuthInitializeLock, useAuthStore } from '../../store/authStore'
import { useSessionExpiredStore } from '../../store/sessionExpiredStore'
import { LoginForm } from './LoginForm'
import { SessionExpiredBanner } from './SessionExpiredBanner'

vi.mock('../../api/auth')
vi.mock('../../utils/userSettingsSync', () => ({
  resetUserSettingsSync: vi.fn(),
  synchronizeUserSettings: vi.fn().mockResolvedValue(undefined),
}))

const writer = { id: 'u1', username: 'marc', email: '', role: 'writer' as const, is_active: true }

function Address() {
  const { pathname, search } = useLocation()
  return <output>{pathname + search}</output>
}

beforeEach(() => {
  resetAuthInitializeLock()
  vi.mocked(authAPI.getCurrentUser).mockResolvedValue(writer)
  useAuthStore.setState({ user: writer, isAuthenticated: true, isLoading: false, bootError: null, initialize: vi.fn(async () => undefined) })
})

afterEach(() => useSessionExpiredStore.setState({ expired: false }))

it('rien tant que la session tient ; expirée, le formulaire reste ouvert puis ramène à la scène', async () => {
  render(
    <MemoryRouter initialEntries={['/scene?scene=forge&vue=script']}>
      <SessionExpiredBanner />
      <Address />
      <Routes>
        <Route path="/login" element={<LoginForm />} />
        <Route path="*" element={null} />
      </Routes>
    </MemoryRouter>,
  )
  expect(screen.queryByTestId('session-expired-banner')).toBeNull()

  useSessionExpiredStore.getState().setExpired(true)
  fireEvent.click(await screen.findByRole('link', { name: 'Se reconnecter' }))
  // Le compte est encore en mémoire : le formulaire ne doit pas renvoyer aussitôt à la scène.
  expect(screen.getByRole('status')).toHaveTextContent('/login')
  expect(screen.queryByTestId('session-expired-banner')).toBeNull()

  fireEvent.change(screen.getByLabelText(/Nom d'utilisateur/), { target: { value: 'marc' } })
  fireEvent.change(screen.getByLabelText(/^Mot de passe/), { target: { value: 'secret' } })
  fireEvent.click(screen.getByRole('button', { name: 'Se connecter' }))
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('/scene?scene=forge&vue=script'))
  expect(useSessionExpiredStore.getState().expired).toBe(false)
  expect(screen.queryByTestId('session-expired-banner')).toBeNull()
})
