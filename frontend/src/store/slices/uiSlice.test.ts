import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as graphAPI from '../../api/graph'
import type { UserResponse } from '../../types/api'
import { useAuthStore } from '../authStore'
import { useGraphStore } from '../graphStore'

vi.mock('../../api/graph', () => ({ validateGraph: vi.fn() }))

const as = (role: UserResponse['role']) =>
  useAuthStore.setState({ user: { id: role, username: role, role, is_active: true }, isAuthenticated: true })

describe('validateGraph', () => {
  beforeEach(() => {
    vi.mocked(graphAPI.validateGraph).mockReset().mockResolvedValue({ errors: [], warnings: [] } as never)
    useGraphStore.getState().resetGraph()
  })
  afterEach(() => useAuthStore.setState({ user: null, isAuthenticated: false }))

  it('compte : la vérification part au serveur', async () => {
    as('writer')
    await useGraphStore.getState().validateGraph()
    expect(graphAPI.validateGraph).toHaveBeenCalledOnce()
  })

  it('invité : aucun appel, la vérification lui est fermée', async () => {
    as('guest')
    await useGraphStore.getState().validateGraph()
    expect(graphAPI.validateGraph).not.toHaveBeenCalled()
  })
})
