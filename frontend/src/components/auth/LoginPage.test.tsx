/** Écran de connexion dans la coque : sans colonne, sans second « Connexion », avec un chemin vers les scènes. */
import { beforeEach, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { useAuthStore } from '../../store/authStore'
import { LoginPage } from './LoginPage'

vi.mock('../scene/palette/ScenePalette', () => ({ ScenePalette: () => null }))
vi.mock('../scene/discussion/AskDrawerHost', () => ({ AskDrawerHost: () => null }))

beforeEach(() => {
  useAuthStore.setState({
    user: { id: 'g', username: 'guest', role: 'guest', is_active: true },
    isAuthenticated: true,
    isLoading: false,
    initialize: vi.fn().mockResolvedValue(undefined),
  })
})

it('invité : titre, formulaire, retour aux scènes, et rien qui demande un compte', () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/login']}>
        <LoginPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  expect(screen.getByRole('heading', { level: 1, name: 'Connexion' })).toBeInTheDocument()
  expect(screen.getByLabelText("Nom d'utilisateur")).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'TOUTES LES SCÈNES' })).toHaveAttribute('href', '/scene')
  expect(screen.queryByTestId('header-login-button')).toBeNull()
  expect(screen.queryByRole('complementary')).toBeNull()
  expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(
    expect.not.arrayContaining(['/usage', '/aide', '/reglages?section=modeles']),
  )
})
