import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import * as authAPI from '../api/auth'
import { resetAuthInitializeLock, SESSION_RETRY_MS, useAuthStore } from './authStore'

vi.mock('../api/auth')
vi.mock('../hooks/useUserSettingsSync', () => ({
  resetUserSettingsSync: vi.fn(),
  synchronizeUserSettings: vi.fn().mockResolvedValue(undefined),
}))

const mockedAuth = vi.mocked(authAPI)

const guestUser = {
  id: 'guest-id',
  username: 'guest',
  email: '',
  role: 'guest' as const,
  is_active: true,
}

const writerUser = {
  id: 'writer-id',
  username: 'writer',
  email: 'w@example.com',
  role: 'writer' as const,
  is_active: true,
}

/** JWT non expiré (exp lointain) pour les tests de session. */
function makeValidToken(): string {
  const header = btoa(JSON.stringify({ alg: 'none' }))
  const payload = btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))
  return `${header}.${payload}.sig`
}

describe('authStore guest-first', () => {
  beforeEach(() => {
    localStorage.clear()
    resetAuthInitializeLock()
    vi.clearAllMocks()
    useAuthStore.setState({
      user: null,
      isAuthenticated: false,
      isLoading: false,
      bootError: null,
    })
    mockedAuth.loginAsGuest.mockResolvedValue({
      access_token: 'guest-token',
      token_type: 'bearer',
      expires_in: 900,
    })
    mockedAuth.refreshToken.mockRejectedValue({ response: { status: 401 } })
    mockedAuth.getCurrentUser.mockResolvedValue(guestUser)
    mockedAuth.logout.mockResolvedValue(undefined)
  })

  it('initialize sans token établit une session guest', async () => {
    await useAuthStore.getState().initialize()

    expect(mockedAuth.loginAsGuest).toHaveBeenCalledOnce()
    expect(useAuthStore.getState().user).toMatchObject({ role: 'guest' })
    expect(useAuthStore.getState().isAuthenticated).toBe(true)
  })

  it('initialize avec token valide restaure le user sans guest', async () => {
    localStorage.setItem('access_token', makeValidToken())
    mockedAuth.getCurrentUser.mockResolvedValue(writerUser)

    await useAuthStore.getState().initialize()

    expect(mockedAuth.loginAsGuest).not.toHaveBeenCalled()
    expect(useAuthStore.getState().user).toMatchObject({ role: 'writer', username: 'writer' })
  })

  it('initialize avec token 401 bascule en guest', async () => {
    localStorage.setItem('access_token', makeValidToken())
    mockedAuth.getCurrentUser
      .mockRejectedValueOnce({ response: { status: 401 } })
      .mockResolvedValueOnce(guestUser)

    await useAuthStore.getState().initialize()

    expect(mockedAuth.loginAsGuest).toHaveBeenCalledOnce()
    expect(useAuthStore.getState().user).toMatchObject({ role: 'guest' })
  })

  it('logout clear puis re-guest', async () => {
    useAuthStore.setState({ user: writerUser, isAuthenticated: true })
    localStorage.setItem('access_token', 'old')

    await useAuthStore.getState().logout()

    expect(mockedAuth.logout).toHaveBeenCalled()
    expect(mockedAuth.loginAsGuest).toHaveBeenCalledOnce()
    expect(useAuthStore.getState().user).toMatchObject({ role: 'guest' })
    expect(useAuthStore.getState().isAuthenticated).toBe(true)
  })

  it('initialize concurrent partage la même promesse', async () => {
    const first = useAuthStore.getState().initialize()
    const second = useAuthStore.getState().initialize()
    await Promise.all([first, second])

    expect(mockedAuth.loginAsGuest).toHaveBeenCalledOnce()
  })

  it('échec guest laisse bootError et permet un retry initialize', async () => {
    mockedAuth.loginAsGuest.mockRejectedValueOnce(new Error('network'))

    await useAuthStore.getState().initialize()

    expect(useAuthStore.getState().isAuthenticated).toBe(false)
    expect(useAuthStore.getState().bootError).toMatch(/invité/i)

    mockedAuth.loginAsGuest.mockResolvedValueOnce({
      access_token: 'guest-token',
      token_type: 'bearer',
      expires_in: 900,
    })
    await useAuthStore.getState().initialize()

    expect(useAuthStore.getState().user).toMatchObject({ role: 'guest' })
    expect(useAuthStore.getState().bootError).toBeNull()
  })

  it('initialize avec access expiré restaure via refresh cookie', async () => {
    const expiredHeader = btoa(JSON.stringify({ alg: 'none' }))
    const expiredPayload = btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) - 60 }))
    localStorage.setItem('access_token', `${expiredHeader}.${expiredPayload}.sig`)
    mockedAuth.refreshToken.mockResolvedValue({
      access_token: makeValidToken(),
      token_type: 'bearer',
      expires_in: 900,
    })
    mockedAuth.getCurrentUser.mockResolvedValue(writerUser)

    await useAuthStore.getState().initialize()

    expect(mockedAuth.refreshToken).toHaveBeenCalledOnce()
    expect(mockedAuth.loginAsGuest).not.toHaveBeenCalled()
    expect(useAuthStore.getState().user).toMatchObject({ role: 'writer', username: 'writer' })
  })

  it('initialize sans token tente refresh avant guest', async () => {
    mockedAuth.refreshToken.mockRejectedValueOnce({ response: { status: 401 } })

    await useAuthStore.getState().initialize()

    expect(mockedAuth.refreshToken).toHaveBeenCalledOnce()
    expect(mockedAuth.loginAsGuest).toHaveBeenCalledOnce()
    expect(useAuthStore.getState().user).toMatchObject({ role: 'guest' })
  })

  it('login libère isLoading après succès', async () => {
    mockedAuth.login.mockResolvedValue({
      access_token: makeValidToken(),
      token_type: 'bearer',
      expires_in: 900,
    })
    mockedAuth.getCurrentUser.mockResolvedValue(writerUser)

    useAuthStore.setState({ isLoading: true })
    await useAuthStore.getState().login('writer', 'secret')

    expect(useAuthStore.getState().isLoading).toBe(false)
    expect(useAuthStore.getState().user).toMatchObject({ role: 'writer' })
  })

  it('login libère isLoading après échec', async () => {
    mockedAuth.login.mockRejectedValue(new Error('bad credentials'))

    useAuthStore.setState({ isLoading: true })
    await expect(useAuthStore.getState().login('x', 'y')).rejects.toThrow('bad credentials')

    expect(useAuthStore.getState().isLoading).toBe(false)
  })
})

describe('panne passagère du serveur', () => {
  const OUTAGES = [
    ['réseau coupé', new Error('Network Error')],
    ['429', { response: { status: 429 } }],
    ['503', { response: { status: 503 } }],
  ] as const
  const expiredToken = `h.${btoa(JSON.stringify({ exp: 1, role: 'writer' }))}.s`

  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    resetAuthInitializeLock()
    localStorage.clear()
    localStorage.setItem('access_token', expiredToken)
    useAuthStore.setState({ user: writerUser, isAuthenticated: true, isLoading: true, bootError: null })
    mockedAuth.loginAsGuest.mockResolvedValue({ access_token: 'guest-token', token_type: 'bearer', expires_in: 900 })
    mockedAuth.getCurrentUser.mockResolvedValue(writerUser)
  })

  afterEach(() => {
    resetAuthInitializeLock()
    vi.useRealTimers()
    vi.mocked(console.error).mockRestore()
  })

  it.each(OUTAGES)('à l’ouverture, l’auteur garde son compte puis la session se revalide (%s)', async (_, outage) => {
    mockedAuth.refreshToken.mockRejectedValueOnce(outage).mockRejectedValueOnce(outage)
    mockedAuth.refreshToken.mockResolvedValueOnce({ access_token: 'neuf', token_type: 'bearer', expires_in: 900 })

    await useAuthStore.getState().initialize()

    expect(useAuthStore.getState()).toMatchObject({ user: writerUser, isAuthenticated: true, isLoading: false })
    expect(localStorage.getItem('access_token')).toBe(expiredToken)
    await vi.advanceTimersByTimeAsync(SESSION_RETRY_MS)
    await vi.advanceTimersByTimeAsync(SESSION_RETRY_MS)
    expect(mockedAuth.refreshToken).toHaveBeenCalledTimes(3)
    expect(mockedAuth.loginAsGuest).not.toHaveBeenCalled()
    expect(useAuthStore.getState().user).toEqual(writerUser)
    await vi.advanceTimersByTimeAsync(SESSION_RETRY_MS * 3)
    expect(mockedAuth.refreshToken).toHaveBeenCalledTimes(3)
  })

  it('une session finalement refusée laisse place à l’invité', async () => {
    mockedAuth.refreshToken
      .mockRejectedValueOnce({ response: { status: 503 } })
      .mockRejectedValueOnce({ response: { status: 401 } })
    await useAuthStore.getState().initialize()
    mockedAuth.getCurrentUser.mockResolvedValue(guestUser)
    await vi.advanceTimersByTimeAsync(SESSION_RETRY_MS)
    expect(mockedAuth.loginAsGuest).toHaveBeenCalledOnce()
    expect(useAuthStore.getState().user).toMatchObject({ role: 'guest' })
  })

  it.each(OUTAGES)('relire le compte ne ferme pas la session (%s)', async (_, outage) => {
    mockedAuth.getCurrentUser.mockRejectedValueOnce(outage)
    await expect(useAuthStore.getState().fetchCurrentUser()).rejects.toBe(outage)
    expect(useAuthStore.getState()).toMatchObject({ user: writerUser, isAuthenticated: true, isLoading: false })
    expect(localStorage.getItem('access_token')).toBe(expiredToken)
    expect(mockedAuth.loginAsGuest).not.toHaveBeenCalled()
  })
})
