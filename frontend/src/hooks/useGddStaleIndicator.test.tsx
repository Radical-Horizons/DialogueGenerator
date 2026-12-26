import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const apiPost = vi.fn()

vi.mock('../api/client', () => ({
  default: {
    post: (...args: unknown[]) => apiPost(...args),
    get: vi.fn(),
    interceptors: {
      request: { use: vi.fn(), eject: vi.fn(), clear: vi.fn() },
      response: { use: vi.fn(), eject: vi.fn(), clear: vi.fn() },
    },
  },
}))

import { useGddStaleIndicator } from './useGddStaleIndicator'

let client: QueryClient
const card = (contextGddContentFingerprint: string, gddContextSelectionsSnapshot: Record<string, unknown>) =>
  renderHook(() => useGddStaleIndicator({ contextGddContentFingerprint, gddContextSelectionsSnapshot }), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  })
const answered = () => waitFor(() => expect(client.getQueryCache().getAll()[0]?.state.status).toBe('success'))

describe('useGddStaleIndicator', () => {
  beforeEach(() => {
    apiPost.mockReset()
    client = new QueryClient()
  })

  it('ne marque pas stale sans empreinte ou snapshot', async () => {
    const { result } = card('', {})
    await act(async () => {})
    expect(result.current).toBe(false)
    expect(apiPost).not.toHaveBeenCalled()
  })

  it('marque stale quand l’API retourne une empreinte différente', async () => {
    apiPost.mockResolvedValue({ data: { fingerprint: 'bbbb' } })
    const { result } = card('aaaa', { characters: ['X'] })
    await waitFor(() => expect(result.current).toBe(true))
    expect(apiPost).toHaveBeenCalled()
  })

  it('n’envoie que le snapshot : l’empreinte ignore les réglages d’affichage du contexte', async () => {
    const snapshot = { characters_full: ['X'] }
    apiPost.mockResolvedValue({ data: { fingerprint: 'v2:aaaa' } })
    const { result } = card('v2:aaaa', snapshot)
    await answered()
    expect(result.current).toBe(false)
    expect(apiPost).toHaveBeenCalledWith('/api/v1/context/gdd-content-fingerprint', {
      context_selections: snapshot,
    })
  })

  it('ne compare pas une empreinte de l’ancien calcul à une empreinte versionnée', async () => {
    apiPost.mockResolvedValue({ data: { fingerprint: 'v2:bbbb' } })
    const { result } = card('a'.repeat(64), { characters_full: ['X'] })
    await answered()
    expect(result.current).toBe(false)
  })

  it('demande une seule fois la même sélection : entre cartes, et quand une carte se remonte', async () => {
    apiPost.mockResolvedValue({ data: { fingerprint: 'v2:bbbb' } })
    const first = card('v2:aaaa', { characters: ['X'] })
    const second = card('v2:bbbb', { characters: ['X'] })
    await waitFor(() => expect(first.result.current).toBe(true))
    expect(second.result.current).toBe(false)
    first.unmount()
    second.unmount()
    expect(card('v2:aaaa', { characters: ['X'] }).result.current).toBe(true)
    expect(apiPost).toHaveBeenCalledTimes(1)
  })
})
