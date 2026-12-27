/**
 * Session invité : les écrans réservés aux comptes ne se montent pas, la connexion ramène à l'adresse
 * demandée, et rien de ce qu'un compte a lu ne reste en cache pour l'invité.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useQuery } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { useAuthStore } from '../store/authStore'
import type { UserResponse } from '../types/api'

const listScenes = vi.hoisted(() => vi.fn<() => Promise<string>>())

vi.mock('../components/scene/shell/SceneShell', () => ({
  SceneShell: function Scenes() {
    return <div>{useQuery({ queryKey: ['scenes'], queryFn: listScenes }).data ?? 'aucune liste'}</div>
  },
}))
vi.mock('../components/scene/shell/NewSceneShortcut', () => ({ NewSceneShortcut: () => null }))
vi.mock('../components/layout/MainLayout', () => ({
  MainLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('../components/usage/UsageDashboard', () => ({ UsageDashboard: () => <div>écran ouvert</div> }))
vi.mock('../components/fiches/GddFichesPage', () => ({ GddFichesPage: () => <div>écran ouvert</div> }))
vi.mock('../components/settings/SettingsPage', () => ({ SettingsPage: () => <div>écran ouvert</div> }))
vi.mock('../components/profiles/ProfilesPage', () => ({ ProfilesPage: () => <div>écran ouvert</div> }))
vi.mock('../components/help/HelpPage', () => ({ HelpPage: () => <div>écran ouvert</div> }))
vi.mock('../utils/logging', () => ({ initLogging: vi.fn() }))

const GUEST: UserResponse = { id: 'g', username: 'guest', role: 'guest', is_active: true }
const MARC: UserResponse = { id: 'w', username: 'marc', role: 'writer', is_active: true }
const signIn = (user: UserResponse) => useAuthStore.setState({ user, isAuthenticated: true })

beforeEach(() => {
  listScenes.mockReset().mockResolvedValue('les scènes de marc')
  useAuthStore.setState({
    isLoading: false,
    initialize: vi.fn().mockResolvedValue(undefined),
    fetchCurrentUser: vi.fn().mockResolvedValue(undefined),
    login: vi.fn(async () => signIn(MARC)),
  })
  signIn(GUEST)
})

describe('App en invité', () => {
  it.each(['/usage', '/fiches?cat=lieux', '/reglages?section=apparence', '/profils', '/aide', '/admin'])(
    '%s : « Cet écran demande un compte. », rien de l’écran n’est monté',
    async (address) => {
      window.history.pushState({}, '', address)
      render(<App />)
      expect(await screen.findByRole('heading', { name: 'Cet écran demande un compte.' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Connexion' })).toHaveAttribute('href', '/login')
      expect(screen.queryByText('écran ouvert')).toBeNull()
      expect(window.location.pathname + window.location.search).toBe(address)
    },
  )

  it('« Connexion » ramène à l’adresse demandée', async () => {
    window.history.pushState({}, '', '/fiches?cat=lieux&fiche=page-forge')
    render(<App />)
    fireEvent.click(await screen.findByRole('link', { name: 'Connexion' }))
    fireEvent.change(screen.getByLabelText(/nom d'utilisateur/i), { target: { value: 'marc' } })
    fireEvent.change(screen.getByLabelText(/mot de passe/i), { target: { value: 'secret' } })
    fireEvent.click(screen.getByRole('button', { name: /se connecter/i }))
    expect(await screen.findByText('écran ouvert')).toBeInTheDocument()
    expect(window.location.pathname + window.location.search).toBe('/fiches?cat=lieux&fiche=page-forge')
  })

  it('déconnexion : la liste lue par le compte ne se montre plus, elle se redemande pour l’invité', async () => {
    signIn(MARC)
    window.history.pushState({}, '', '/scene')
    render(<App />)
    expect(await screen.findByText('les scènes de marc')).toBeInTheDocument()

    let answer: (list: string) => void = () => {}
    listScenes.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    act(() => signIn(GUEST))
    await waitFor(() => expect(screen.queryByText('les scènes de marc')).toBeNull())
    await act(async () => answer('la scène ouverte'))
    expect(await screen.findByText('la scène ouverte')).toBeInTheDocument()
  })
})
