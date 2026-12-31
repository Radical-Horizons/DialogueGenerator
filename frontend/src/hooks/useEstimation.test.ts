/** Une estimation lente ne doit ni remplacer la suivante, ni écrire après la fermeture de l'écran. */
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { estimateCost, estimateOpeningCost } from '../api/graph'
import { getBudget } from '../api/costs'
import type { EstimateCostRequest, EstimateCostResponse } from '../types/graph'
import type { GenerateUnityDialogueRequest } from '../types/api'
import { useEstimation, type EstimationInput } from './useEstimation'

vi.mock('../api/graph', () => ({ estimateCost: vi.fn(), estimateOpeningCost: vi.fn() }))
vi.mock('../api/costs', () => ({ getBudget: vi.fn() }))

const DEBOUNCE_MS = 400

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const request = (instructions: string) => ({ user_instructions: instructions }) as unknown as EstimateCostRequest
const response = (promptTokens: number) =>
  ({ prompt_tokens: promptTokens, completion_tokens: 0, estimated_cost_usd: 0.01, estimated_cost_eur: 0.0092 }) as unknown as EstimateCostResponse
const input = (instructions: string): EstimationInput => ({ type: 'graph', request: request(instructions) })

async function flushDebounce() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
  })
}

describe('useEstimation', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.mocked(getBudget).mockResolvedValue({ amount: 0, quota: 10 } as Awaited<ReturnType<typeof getBudget>>)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it('compare au budget le coût en euros, pas celui facturé en dollars', async () => {
    vi.mocked(getBudget).mockResolvedValue({ amount: 9.9905, quota: 10 } as Awaited<ReturnType<typeof getBudget>>)
    vi.mocked(estimateCost).mockResolvedValueOnce(response(200))
    const { result } = renderHook(() => useEstimation(input('au bord du budget')))
    await flushDebounce()

    expect(result.current.budgetExceeded).toBe(false)
  })

  it('garde l’estimation de la dernière demande quand la précédente répond après elle', async () => {
    const slow = deferred<EstimateCostResponse>()
    vi.mocked(estimateCost).mockReturnValueOnce(slow.promise).mockResolvedValueOnce(response(200))
    const { result, rerender } = renderHook(({ value }) => useEstimation(value), {
      initialProps: { value: input('ancienne') },
    })
    await flushDebounce()
    rerender({ value: input('nouvelle') })
    await flushDebounce()
    expect(result.current.result?.prompt_tokens).toBe(200)

    await act(async () => slow.resolve(response(100)))

    expect(result.current.result?.prompt_tokens).toBe(200)
  })

  it('une ancienne demande qui échoue n’efface pas l’estimation affichée', async () => {
    const slow = deferred<EstimateCostResponse>()
    vi.mocked(estimateCost).mockReturnValueOnce(slow.promise).mockResolvedValueOnce(response(200))
    const { result, rerender } = renderHook(({ value }) => useEstimation(value), {
      initialProps: { value: input('ancienne') },
    })
    await flushDebounce()
    rerender({ value: input('nouvelle') })
    await flushDebounce()

    await act(async () => slow.reject(new Error('Network Error')))

    expect(result.current.result?.prompt_tokens).toBe(200)
  })

  it('première réplique : son propre coût, comparé au budget comme celui d’une suite', async () => {
    const opening = { user_instructions: 'ouverture' } as unknown as GenerateUnityDialogueRequest
    vi.mocked(estimateOpeningCost).mockResolvedValueOnce(response(300))
    vi.mocked(getBudget).mockResolvedValue({ amount: 9.995, quota: 10 } as Awaited<ReturnType<typeof getBudget>>)
    const { result } = renderHook(() => useEstimation({ type: 'opening', request: opening }))
    await flushDebounce()

    expect(estimateOpeningCost).toHaveBeenCalledWith(opening)
    expect(result.current.result?.prompt_tokens).toBe(300)
    expect(result.current.budgetExceeded).toBe(true)
  })

  it('n’écrit plus rien une fois l’écran fermé', async () => {
    const slow = deferred<EstimateCostResponse>()
    vi.mocked(estimateCost).mockReturnValueOnce(slow.promise)
    const { unmount } = renderHook(() => useEstimation(input('seule')))
    await flushDebounce()
    unmount()

    slow.resolve(response(100))
    await vi.runAllTimersAsync()

    expect(getBudget).not.toHaveBeenCalled()
  })
})
