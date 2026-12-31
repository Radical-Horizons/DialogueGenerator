/**
 * Un jeton expiré se renouvelle sans que l'auteur le voie. Une panne passagère (réseau, 429, 5xx)
 * ne ferme jamais la session : seul un refus du serveur (401, 403) l'efface.
 */
import axios, { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSessionExpiredStore } from '../store/sessionExpiredStore'
import apiClient, { isSessionRefused } from './client'

const jwt = (role: string, id: string) => `h.${btoa(JSON.stringify({ role, id }))}.s`
const EXPIRED = jwt('writer', 'ancien')
const RENEWED = jwt('writer', 'neuf')
const GUEST_EXPIRED = jwt('guest', 'ancien')
const GUEST_RENEWED = jwt('guest', 'neuf')

type Reply = number | 'réseau' | { access_token: string }
let renewals: string[]
let received: string[]

function fail(config: InternalAxiosRequestConfig, status: number): never {
  const response = { status, data: {}, statusText: '', headers: {}, config }
  throw new AxiosError(`HTTP ${status}`, 'ERR_BAD_REQUEST', config, null, response)
}

/** Serveur joué : les routes protégées n'acceptent que `accepted`, le renouvellement suit `replies`. */
function serve(accepted: string[], replies: Reply[]) {
  const adapter: AxiosAdapter = async (config) => {
    const url = config.url ?? ''
    if (/\/auth\/(refresh|guest)$/.test(url)) {
      renewals.push(url.endsWith('guest') ? 'guest' : 'refresh')
      const reply = replies.shift() ?? 500
      await new Promise((resolve) => setTimeout(resolve, 5))
      if (reply === 'réseau') throw new AxiosError('Network Error', 'ERR_NETWORK', config)
      if (typeof reply === 'number') fail(config, reply)
      return { status: 200, data: reply, statusText: '', headers: {}, config }
    }
    const sent = String(config.headers.Authorization ?? '').replace('Bearer ', '')
    received.push(sent)
    if (!accepted.includes(sent)) fail(config, 401)
    return { status: 200, data: 'ok', statusText: '', headers: {}, config }
  }
  apiClient.defaults.adapter = adapter
  axios.defaults.adapter = adapter
}

const initialAdapters = [apiClient.defaults.adapter, axios.defaults.adapter]

beforeEach(() => {
  renewals = []
  received = []
  localStorage.setItem('access_token', EXPIRED)
  useSessionExpiredStore.setState({ expired: false })
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})

afterEach(() => {
  apiClient.defaults.adapter = initialAdapters[0]
  axios.defaults.adapter = initialAdapters[1]
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('jeton expiré', () => {
  it('renouvelle une seule fois pour des requêtes simultanées, puis les rejoue', async () => {
    serve([RENEWED], [{ access_token: RENEWED }])
    const responses = await Promise.all([apiClient.get('/a'), apiClient.get('/b'), apiClient.get('/c')])
    expect(responses.map((response) => response.data)).toEqual(['ok', 'ok', 'ok'])
    expect(renewals).toEqual(['refresh'])
    expect(localStorage.getItem('access_token')).toBe(RENEWED)
  })

  it('rejoue avec le jeton du moment une requête partie avant le renouvellement', async () => {
    serve([RENEWED], [])
    const late = apiClient.get('/a')
    await Promise.resolve()
    localStorage.setItem('access_token', RENEWED)
    await late
    expect(renewals.length + received.length).toBeLessThanOrEqual(2)
    expect(renewals).toEqual([])
  })

  it.each<Reply>(['réseau', 408, 429, 500, 503])(
    'garde la session quand le renouvellement échoue pour une panne passagère (%s)',
    async (reply) => {
      serve([RENEWED], [reply, { access_token: RENEWED }])
      const error = await apiClient.put('/document').catch((reason: unknown) => reason)
      expect(localStorage.getItem('access_token')).toBe(EXPIRED)
      // L'autosave ne relance que sur la vraie cause : un 401 serait définitif pour lui.
      expect((error as AxiosError).response?.status).toBe(reply === 'réseau' ? undefined : reply)
      expect((await apiClient.put('/document')).data).toBe('ok')
      expect(useSessionExpiredStore.getState().expired).toBe(false)
    },
  )

  it.each([401, 403])('efface la session refusée par le serveur (%s)', async (status) => {
    serve([], [status])
    const error = await apiClient.get('/a').catch((reason: unknown) => reason)
    expect(isSessionRefused(error)).toBe(true)
    expect(localStorage.getItem('access_token')).toBeNull()
    expect(useSessionExpiredStore.getState().expired).toBe(true)
  })

  it('n’écrase pas un compte connecté pendant le renouvellement', async () => {
    const other = jwt('writer', 'autre compte')
    serve([RENEWED, other], [{ access_token: RENEWED }])
    const pending = apiClient.get('/a')
    await vi.waitFor(() => expect(renewals).toEqual(['refresh']))
    localStorage.setItem('access_token', other)
    await pending
    expect(localStorage.getItem('access_token')).toBe(other)
  })
})

describe('session invité expirée', () => {
  beforeEach(() => localStorage.setItem('access_token', GUEST_EXPIRED))

  it('ouvre une nouvelle session invité et rejoue la requête', async () => {
    serve([GUEST_RENEWED], [{ access_token: GUEST_RENEWED }])
    expect((await apiClient.get('/scenes')).data).toBe('ok')
    expect(renewals).toEqual(['guest'])
  })

  it('ne boucle pas si le serveur refuse aussi la nouvelle session', async () => {
    serve([], [{ access_token: GUEST_RENEWED }, { access_token: GUEST_RENEWED }])
    await expect(apiClient.get('/scenes')).rejects.toThrow()
    await expect(apiClient.get('/scenes')).rejects.toThrow()
    expect(renewals).toEqual(['guest'])
    expect(localStorage.getItem('access_token')).toBeNull()
    expect(useSessionExpiredStore.getState().expired).toBe(false)
  })
})

it('ne renouvelle rien quand une route de session répond 401', async () => {
  serve([], [401])
  await expect(apiClient.post('/api/v1/auth/refresh', {})).rejects.toThrow()
  await expect(apiClient.post('/api/v1/auth/login', {})).rejects.toThrow()
  expect(renewals).toEqual(['refresh'])
})
