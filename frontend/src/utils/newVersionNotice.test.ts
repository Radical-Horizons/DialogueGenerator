import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toastManager } from '../components/shared/Toast'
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
beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(toastManager, 'show').mockImplementation(() => 'toast')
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
    stop = watchForNewVersion()
    first.dispatchEvent(new Event('controllerchange'))
    install(undefined)
    expect(() => watchForNewVersion()()).not.toThrow()
    expect(toastManager.show).not.toHaveBeenCalled()
  })

  it('l’annonce une seule fois, avec un bouton pour recharger', () => {
    const worker = new FakeServiceWorker({})
    install(worker)
    stop = watchForNewVersion()
    worker.dispatchEvent(new Event('controllerchange'))
    worker.dispatchEvent(new Event('controllerchange'))
    expect(toastManager.show).toHaveBeenCalledOnce()
    const [message, type, duration, actions] = vi.mocked(toastManager.show).mock.calls[0]
    expect([message, type]).toEqual(['Nouvelle version disponible.', 'info'])
    expect(duration).toBeGreaterThan(24 * 60 * 60 * 1000)
    expect(actions?.map((action) => action.label)).toEqual(['Recharger'])
  })

  it('cherche une mise à jour au retour sur l’onglet et chaque heure', async () => {
    const worker = new FakeServiceWorker({})
    install(worker)
    stop = watchForNewVersion()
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
