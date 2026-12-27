import { describe, expect, it, vi } from 'vitest'
import { createSlotRuntime } from './runtime'

describe('createSlotRuntime', () => {
  it('un emplacement ne suit qu’un flux : le précédent est refermé avant d’ouvrir le suivant', () => {
    const runtime = createSlotRuntime()
    const calls: string[] = []
    runtime.setStream('k', () => ({ close: () => calls.push('ferme 1') }))
    runtime.setStream('k', () => {
      calls.push('ouvre 2')
      return { close: () => calls.push('ferme 2') }
    })
    expect(calls).toEqual(['ferme 1', 'ouvre 2'])
  })

  it('reset : flux refermés, tout oublié, sauf la garde du lot et la suite des identifiants', () => {
    const runtime = createSlotRuntime()
    const close = vi.fn()
    const guard = { refusal: () => 'le lot l’écrit', reading: () => null }
    const used = runtime.nextRunId()
    runtime.lotGuard = guard
    runtime.setStream('k', () => ({ close }))
    runtime.groups.set(used, { kept: false, saving: null })
    runtime.startingGroups.set('g', { dialogueId: 'd', parentNodeId: 'START', choiceKey: 'c', outcomes: ['failure'] })
    runtime.placing.add('k')
    runtime.budgetWarnedAt = 12
    runtime.budgetRequest = Promise.resolve()

    runtime.reset()

    expect(close).toHaveBeenCalledTimes(1)
    expect([runtime.groups.size, runtime.startingGroups.size, runtime.placing.size]).toEqual([0, 0, 0])
    expect(runtime.budgetWarnedAt).toBe(Number.NEGATIVE_INFINITY)
    expect(runtime.budgetRequest).toBeNull()
    expect(runtime.lotGuard).toBe(guard)
    expect(runtime.nextRunId()).toBeGreaterThan(used)
  })
})
