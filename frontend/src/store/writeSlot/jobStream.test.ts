import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openJobStream, WRITE_SLOT_RECONNECT_GRACE_MS } from './jobStream'
import { FakeEventSource, lastStream } from '../../testFixtures/generationJobs'
import { SSE_STALL_TIMEOUT_MS } from '../../utils/sseStallWatchdog'

const draft = (line: string) => ({ title: '', line, choices: [] })

let frames: (() => void)[]
const nextFrame = () => frames.splice(0).forEach((frame) => frame())

function open() {
  const handlers = { onProgress: vi.fn(), onEnd: vi.fn(), onLost: vi.fn() }
  const stream = openJobStream('/jobs/j/stream', handlers)
  return { ...handlers, stream, source: lastStream() }
}

beforeEach(() => {
  vi.useFakeTimers()
  frames = []
  FakeEventSource.instances = []
  vi.stubGlobal('EventSource', FakeEventSource)
  vi.stubGlobal('requestAnimationFrame', (frame: () => void) => frames.push(frame))
  vi.stubGlobal('cancelAnimationFrame', () => {
    frames = []
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('openJobStream', () => {
  it('une seule progression par image : dernier brouillon, trace mise bout à bout, dernier coût', () => {
    const { onProgress, source } = open()
    source.emit({ type: 'draft', draft: draft('Je'), cost_engaged_usd: 0.001 })
    source.emit({ type: 'trace', delta: 'Il ' })
    source.emit({ type: 'trace', delta: 'hésite.', received_tokens: 12 })
    source.emit({ type: 'draft', draft: draft('Je pars.'), cost_engaged_usd: 0.002 })
    expect(onProgress).not.toHaveBeenCalled()
    nextFrame()
    expect(onProgress.mock.calls).toEqual([
      [{ draft: draft('Je pars.'), trace: 'Il hésite.', costEngagedUsd: 0.002, receivedTokens: 12 }],
    ])
  })

  it('un événement d’avancement sans texte (« sent », ou un que cette version ignore) ne ferme pas le flux', () => {
    const { onProgress, onEnd, source } = open()
    source.emit({ type: 'sent', cost_engaged_usd: 0.004, received_tokens: 0 })
    source.emit({ type: 'à venir' })
    nextFrame()
    expect(onProgress).toHaveBeenCalledWith({ trace: '', costEngagedUsd: 0.004, receivedTokens: 0 })
    source.emit({ type: 'complete', result: {} })
    expect(onEnd.mock.calls).toEqual([[{ type: 'complete', result: {} }]])
  })

  it('fin : ce qui attendait l’image passe d’abord, puis le flux est refermé et muet', () => {
    const { onProgress, onEnd, onLost, source } = open()
    source.emit({ type: 'draft', draft: draft('Je pars.') })
    source.emit({ type: 'cancelled', cost_engaged_usd: 0.003 })
    expect(onProgress).toHaveBeenCalledWith({ draft: draft('Je pars.'), trace: '', costEngagedUsd: 0.003 })
    expect(onProgress.mock.invocationCallOrder[0]).toBeLessThan(onEnd.mock.invocationCallOrder[0])
    expect(source.readyState).toBe(FakeEventSource.CLOSED)
    source.cut(FakeEventSource.CLOSED)
    vi.advanceTimersByTime(SSE_STALL_TIMEOUT_MS * 2)
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(onLost).not.toHaveBeenCalled()
  })

  it('message illisible : ignoré, la suite passe', () => {
    const { onEnd, source } = open()
    source.onmessage?.({ data: '{coupé' })
    source.emit({ type: 'complete', result: {} })
    expect(onEnd).toHaveBeenCalledWith({ type: 'complete', result: {} })
  })

  it('reconnexion du navigateur : le délai de grâce part de la première erreur, un message l’annule', () => {
    const { onLost, source } = open()
    source.cut(FakeEventSource.CONNECTING)
    vi.advanceTimersByTime(WRITE_SLOT_RECONNECT_GRACE_MS - 1)
    source.cut(FakeEventSource.CONNECTING)
    source.emit({ type: 'trace', delta: 'Il' })
    vi.advanceTimersByTime(WRITE_SLOT_RECONNECT_GRACE_MS - 1)
    expect(onLost).not.toHaveBeenCalled()
    source.cut(FakeEventSource.CONNECTING)
    vi.advanceTimersByTime(1)
    source.cut(FakeEventSource.CONNECTING)
    vi.advanceTimersByTime(WRITE_SLOT_RECONNECT_GRACE_MS - 1)
    expect(onLost).toHaveBeenCalledTimes(1)
    expect(source.readyState).toBe(FakeEventSource.CLOSED)
  })

  it('perdu dans un onglet masqué, sans aucune image : le texte déjà reçu passe avant la perte', () => {
    const { onProgress, onLost, source } = open()
    source.emit({ type: 'draft', draft: draft('Je pars.') })
    source.cut(FakeEventSource.CLOSED)
    expect(onProgress).toHaveBeenCalledWith({ draft: draft('Je pars.'), trace: '' })
    expect(onProgress.mock.invocationCallOrder[0]).toBeLessThan(onLost.mock.invocationCallOrder[0])
  })

  it('serveur muet : perdu une seule fois', () => {
    const { onLost } = open()
    vi.advanceTimersByTime(SSE_STALL_TIMEOUT_MS * 3)
    expect(onLost).toHaveBeenCalledTimes(1)
  })

  it('refermé par l’appelant : plus rien ne lui parvient', () => {
    const { onProgress, onLost, source, stream } = open()
    source.emit({ type: 'draft', draft: draft('Je') })
    stream.close()
    nextFrame()
    source.cut(FakeEventSource.CLOSED)
    vi.advanceTimersByTime(SSE_STALL_TIMEOUT_MS * 2)
    expect(onProgress).not.toHaveBeenCalled()
    expect(onLost).not.toHaveBeenCalled()
  })
})
