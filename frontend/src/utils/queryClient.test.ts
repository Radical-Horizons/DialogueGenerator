import { MutationObserver, onlineManager, QueryObserver } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRefusal } from '../testFixtures/apiErrors'
import { createQueryClient } from './queryClient'

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  onlineManager.setOnline(true)
  vi.useRealTimers()
})

describe('lecture en échec', () => {
  const callsWhenFailed = async (error: unknown) => {
    const read = vi.fn().mockRejectedValue(error)
    const client = createQueryClient()
    const reading = client.fetchQuery({ queryKey: ['x'], queryFn: read })
    const failed = expect(reading).rejects.toBe(error)
    await vi.advanceTimersByTimeAsync(10_000)
    await failed
    return read.mock.calls.length
  }

  it.each([400, 403, 404, 429])('refus %s : aucune relance', async (status) => {
    expect(await callsWhenFailed(apiRefusal('Refusé.', { status }))).toBe(1)
  })

  it.each([
    ['500', apiRefusal('Panne.', { status: 500 })],
    ['serveur injoignable', Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' })],
  ])('%s : une seule relance', async (_name, error) => {
    expect(await callsWhenFailed(error)).toBe(2)
  })
})

describe('Wi-Fi coupé, serveur local joignable', () => {
  it('une lecture part et aboutit', async () => {
    onlineManager.setOnline(false)
    const observer = new QueryObserver(createQueryClient(), { queryKey: ['x'], queryFn: async () => 'lu' })
    const stop = observer.subscribe(() => {})
    await vi.advanceTimersByTimeAsync(0)
    expect(observer.getCurrentResult()).toMatchObject({ status: 'success', data: 'lu' })
    stop()
  })

  it('une action part et aboutit', async () => {
    onlineManager.setOnline(false)
    const observer = new MutationObserver(createQueryClient(), { mutationFn: async () => 'fait' })
    await expect(observer.mutate()).resolves.toBe('fait')
  })

  it('au retour du réseau, une lecture affichée se relit', async () => {
    onlineManager.setOnline(false)
    const read = vi.fn().mockResolvedValue('lu')
    const client = createQueryClient()
    client.mount()
    const stop = new QueryObserver(client, { queryKey: ['x'], queryFn: read }).subscribe(() => {})
    await vi.advanceTimersByTimeAsync(0)
    onlineManager.setOnline(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(read).toHaveBeenCalledTimes(2)
    stop()
    client.unmount()
  })
})
