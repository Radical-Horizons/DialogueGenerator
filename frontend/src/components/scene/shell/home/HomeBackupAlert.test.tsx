/** Alerte de sauvegarde sur l'Accueil des scènes : pour l'administrateur, et seulement en panne. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../../api/sceneBackups', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../api/sceneBackups')>()),
  getSceneBackups: vi.fn(),
}))

import { getSceneBackups, type SceneBackups } from '../../../../api/sceneBackups'
import { useAuthStore } from '../../../../store/authStore'
import type { UserResponse } from '../../../../types/api'
import { SceneHome } from '../SceneHome'

const user = (role: UserResponse['role']): UserResponse => ({
  id: 'u1',
  username: 'marc',
  email: '',
  role,
  is_active: true,
})

const backups = (over: Partial<SceneBackups> = {}): SceneBackups => ({
  archives: [],
  late: false,
  late_days: 0,
  failure: null,
  running: false,
  remote: { status: 'off', at: null, reason: null },
  ...over,
})
const LATE = backups({ late: true, late_days: 2, failure: 'disque du serveur plein' })

function renderHome() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <SceneHome
          scenes={[]}
          isLoading={false}
          loadFailure={null}
          onRetryLoad={vi.fn()}
          creating={false}
          createError={null}
          onOpenScene={vi.fn()}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => vi.clearAllMocks())
afterEach(() => useAuthStore.setState({ user: null }))

describe('HomeBackupAlert', () => {
  it('administrateur, sauvegarde manquée : la raison et le chemin, même sans aucune scène', async () => {
    useAuthStore.setState({ user: user('admin') })
    vi.mocked(getSceneBackups).mockResolvedValue(LATE)
    renderHome()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Dernière sauvegarde il y a 2 jours')
    expect(alert).toHaveTextContent('Dernier essai en échec : disque du serveur plein.')
    expect(screen.getByRole('link', { name: 'Ouvrir les sauvegardes' })).toHaveAttribute(
      'href',
      '/reglages?section=sauvegardes',
    )
  })

  it('administrateur, tout va bien : rien', async () => {
    useAuthStore.setState({ user: user('admin') })
    vi.mocked(getSceneBackups).mockResolvedValue(backups())
    renderHome()
    await waitFor(() => expect(getSceneBackups).toHaveBeenCalled())
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it.each(['writer', 'guest'] as const)('%s : ni alerte, ni requête', (role) => {
    useAuthStore.setState({ user: user(role) })
    vi.mocked(getSceneBackups).mockResolvedValue(LATE)
    renderHome()
    expect(getSceneBackups).not.toHaveBeenCalled()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
