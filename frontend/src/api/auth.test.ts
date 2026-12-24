import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./client', () => ({
  default: {
    post: vi.fn(),
  },
}))

import apiClient from './client'
import { changePassword } from './auth'

describe('changePassword', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  it('remplace l’access token révoqué par celui de la réponse', async () => {
    localStorage.setItem('access_token', 'jeton-revoque')
    vi.mocked(apiClient.post).mockResolvedValue({
      data: { access_token: 'jeton-neuf', token_type: 'bearer', expires_in: 900 },
    } as Awaited<ReturnType<typeof apiClient.post>>)
    const payload = { current_password: 'ancien-passe', new_password: 'nouveau-passe' }

    await changePassword(payload)

    expect(apiClient.post).toHaveBeenCalledWith('/api/v1/auth/me/password', payload)
    expect(localStorage.getItem('access_token')).toBe('jeton-neuf')
  })

  it('garde le jeton courant si le changement est refusé', async () => {
    localStorage.setItem('access_token', 'jeton-courant')
    vi.mocked(apiClient.post).mockRejectedValue({ response: { status: 401 } })

    await expect(
      changePassword({ current_password: 'faux', new_password: 'nouveau-passe' }),
    ).rejects.toBeDefined()

    expect(localStorage.getItem('access_token')).toBe('jeton-courant')
  })
})
