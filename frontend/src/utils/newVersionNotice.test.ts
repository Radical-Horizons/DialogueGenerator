import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { saveGraphBeforeLeaving } from '../store/utils/saveGraphBeforeLeaving'
import { reloadAfterSave, SAVE_BEFORE_RELOAD_MS, watchForNewVersion } from './newVersionNotice'

vi.mock('../store/utils/saveGraphBeforeLeaving', () => ({ saveGraphBeforeLeaving: vi.fn() }))

class FakeServiceWorker extends EventTarget {
  update = vi.fn().mockResolvedValue(undefined)
  getRegistration = vi.fn().mockResolvedValue({ update: this.update })
  constructor(readonly controller: object | null) {
    super()
  }
}

function install(serviceWorker: FakeServiceWorker | undefined) {
  Object.defineProperty(navigator, 'serviceWorker', { value: serviceWorker, configurable: true })
}

let stop = () => {}
const announced = vi.fn()
beforeEach(() => {
  vi.useFakeTimers()
  announced.mockClear()
})
afterEach(() => {
  stop()
  stop = () => {}
  Reflect.deleteProperty(navigator, 'serviceWorker')
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('nouvelle version', () => {
  it('ne dit rien à la première installation, ni sans service worker', () => {
    const first = new FakeServiceWorker(null)
    install(first)
    stop = watchForNewVersion(announced)
    first.dispatchEvent(new Event('controllerchange'))
    install(undefined)
    expect(() => watchForNewVersion(announced)()).not.toThrow()
    expect(announced).not.toHaveBeenCalled()
  })

  it('l’annonce une seule fois', () => {
    const worker = new FakeServiceWorker({})
    install(worker)
    stop = watchForNewVersion(announced)
    worker.dispatchEvent(new Event('controllerchange'))
    worker.dispatchEvent(new Event('controllerchange'))
    expect(announced).toHaveBeenCalledOnce()
  })

  it('cherche une mise à jour au retour sur l’onglet et chaque heure', async () => {
    const worker = new FakeServiceWorker({})
    install(worker)
    stop = watchForNewVersion(announced)
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000)
    expect(worker.update).toHaveBeenCalledTimes(2)
    stop()
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000)
    expect(worker.update).toHaveBeenCalledTimes(2)
  })

  it('attend l’enregistrement en cours avant de recharger, puis renonce à l’attendre', async () => {
    const reload = vi.fn()
    let saved = () => {}
    vi.mocked(saveGraphBeforeLeaving).mockReturnValueOnce(new Promise((resolve) => (saved = () => resolve())))
    const pending = reloadAfterSave(reload)
    await vi.advanceTimersByTimeAsync(1000)
    expect(reload).not.toHaveBeenCalled()
    saved()
    await pending
    expect(reload).toHaveBeenCalledOnce()

    vi.mocked(saveGraphBeforeLeaving).mockReturnValueOnce(new Promise(() => {}))
    void reloadAfterSave(reload)
    await vi.advanceTimersByTimeAsync(SAVE_BEFORE_RELOAD_MS)
    expect(reload).toHaveBeenCalledTimes(2)
  })
})
