/** Exemple affiché ou masqué : préférence du compte, gardée aussi sur ce poste. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const putUserSettingsNamespace = vi.hoisted(() => vi.fn())
const getAllUserSettings = vi.hoisted(() => vi.fn())
vi.mock('../api/userSettings', () => ({ putUserSettingsNamespace, getAllUserSettings }))

async function loadStore() {
  vi.resetModules()
  const { useSampleSceneStore } = await import('./sampleSceneStore')
  const { useAuthStore } = await import('./authStore')
  const { synchronizeUserSettings } = await import('../utils/userSettingsSync')
  useAuthStore.setState({
    isAuthenticated: true,
    user: { id: 'u1', username: 'auteur', role: 'writer', is_active: true },
  })
  return { store: useSampleSceneStore, synchronizeUserSettings }
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  putUserSettingsNamespace.mockResolvedValue({})
  getAllUserSettings.mockResolvedValue({ settings: {} })
})

describe('sampleSceneStore', () => {
  it('affiché par défaut ; masquer s’envoie au compte et tient au rechargement', async () => {
    const { store } = await loadStore()
    expect(store.getState().hidden).toBe(false)
    store.getState().setHidden(true)
    await vi.waitFor(() => expect(store.getState().saveState.status).toBe('saved'))
    expect(putUserSettingsNamespace).toHaveBeenCalledWith('interface', { sample_scene: { hidden: true } })
    expect((await loadStore()).store.getState().hidden).toBe(true)
  })

  it('envois en série : le dernier choix arrive le dernier', async () => {
    const { store } = await loadStore()
    store.getState().setHidden(true)
    store.getState().setHidden(false)
    await vi.waitFor(() => expect(putUserSettingsNamespace).toHaveBeenCalledTimes(2))
    expect(putUserSettingsNamespace.mock.calls.map((call) => call[1].sample_scene.hidden)).toEqual([true, false])
  })

  it('serveur en panne : le choix tient sur ce poste, et le réglage le dit', async () => {
    putUserSettingsNamespace.mockRejectedValue(new Error('500'))
    const { store } = await loadStore()
    store.getState().setHidden(true)
    await vi.waitFor(() =>
      expect(store.getState().saveState).toEqual({ status: 'error', reason: 'RÉGLAGE GARDÉ SUR CE POSTE' }),
    )
    expect(store.getState().hidden).toBe(true)
  })
})
