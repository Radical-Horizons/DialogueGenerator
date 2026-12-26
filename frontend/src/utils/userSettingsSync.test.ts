import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  getAllUserSettings,
  putUserSettingsNamespace,
} from '../api/userSettings'
import {
  registerContextSettingsAdapter,
  resetUserSettingsSync,
  SETTINGS_OWNER_STORAGE_KEY,
  subscribeUserSettingsHydration,
  synchronizeUserSettings,
} from './userSettingsSync'
import { USER_SETTING_STORAGE_KEYS } from './userSettingsRegistry'
import type { UserResponse } from '../types/api'
import { useSceneGenerationSettingsStore } from '../store/sceneGenerationSettingsStore'
import { defaultSceneGenerationSettings } from './sceneGenerationSettings'

vi.mock('../api/userSettings', () => ({
  getAllUserSettings: vi.fn(),
  putUserSettingsNamespace: vi.fn(),
}))

const writer: UserResponse = {
  id: 'writer-id',
  username: 'writer',
  role: 'writer',
  is_active: true,
}

describe('user settings synchronization', () => {
  let hydratedContext: unknown

  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    resetUserSettingsSync()
    hydratedContext = undefined
    registerContextSettingsAdapter({
      hydrate: (value) => {
        hydratedContext = value
      },
    })
  })

  it('hydrate le cache et les adapters avec le serveur prioritaire', async () => {
    const listener = vi.fn()
    const unsubscribe = subscribeUserSettingsHydration(listener)
    vi.mocked(getAllUserSettings).mockResolvedValue({
      context: { config: { organization: 'minimal' } },
      generation: {
        author_profile: 'Profil serveur',
        slop_detection: { include_repetitions: false },
      },
    })

    await synchronizeUserSettings(writer)

    expect(hydratedContext).toEqual({ organization: 'minimal' })
    expect(localStorage.getItem(USER_SETTING_STORAGE_KEYS.authorProfile)).toBe(
      'Profil serveur',
    )
    expect(JSON.parse(localStorage.getItem(USER_SETTING_STORAGE_KEYS.slopDetection) ?? '')).toEqual({
      include_repetitions: false,
    })
    expect(listener).toHaveBeenCalledOnce()
    expect(putUserSettingsNamespace).not.toHaveBeenCalled()
    unsubscribe()
  })

  it('migre seulement les clés absentes du serveur', async () => {
    localStorage.setItem(
      USER_SETTING_STORAGE_KEYS.context,
      JSON.stringify({ state: { organization: 'narrative' }, version: 0 }),
    )
    localStorage.setItem(USER_SETTING_STORAGE_KEYS.authorProfile, 'Profil local')
    localStorage.setItem(
      USER_SETTING_STORAGE_KEYS.slopDetection,
      JSON.stringify({ include_repetitions: true }),
    )
    vi.mocked(getAllUserSettings).mockResolvedValue({
      generation: { author_profile: 'Profil serveur' },
    })
    vi.mocked(putUserSettingsNamespace).mockResolvedValue({})

    await synchronizeUserSettings(writer)

    expect(putUserSettingsNamespace).toHaveBeenCalledWith('context', {
      config: { organization: 'narrative' },
    })
    expect(putUserSettingsNamespace).toHaveBeenCalledWith('generation', {
      slop_detection: { include_repetitions: true },
    })
    expect(localStorage.getItem(USER_SETTING_STORAGE_KEYS.authorProfile)).toBe(
      'Profil serveur',
    )
  })

  it('ne pousse rien pour un compte neuf sans cache local', async () => {
    vi.mocked(getAllUserSettings).mockResolvedValue({})

    await synchronizeUserSettings(writer)

    expect(putUserSettingsNamespace).not.toHaveBeenCalled()
  })

  it('ignore les guests', async () => {
    await synchronizeUserSettings({ ...writer, id: 'guest', role: 'guest' })

    expect(getAllUserSettings).not.toHaveBeenCalled()
  })

  it('ne migre pas le localStorage d’un autre compte', async () => {
    localStorage.setItem(SETTINGS_OWNER_STORAGE_KEY, 'other-user')
    localStorage.setItem(
      USER_SETTING_STORAGE_KEYS.context,
      JSON.stringify({ state: { organization: 'narrative' }, version: 0 }),
    )
    localStorage.setItem(USER_SETTING_STORAGE_KEYS.authorProfile, 'Profil local')
    vi.mocked(getAllUserSettings).mockResolvedValue({})

    await synchronizeUserSettings(writer)

    expect(putUserSettingsNamespace).not.toHaveBeenCalled()
    expect(localStorage.getItem(USER_SETTING_STORAGE_KEYS.authorProfile)).toBeNull()
    expect(localStorage.getItem(SETTINGS_OWNER_STORAGE_KEY)).toBe('writer-id')
  })

  it('désactive les PUT après un échec GET', async () => {
    vi.mocked(getAllUserSettings).mockRejectedValue(new Error('network'))

    await synchronizeUserSettings(writer)

    const { queueUserSettingUpdate } = await import('./userSettingsSync')
    queueUserSettingUpdate('generation', 'author_profile', 'x')
    expect(putUserSettingsNamespace).not.toHaveBeenCalled()
  })

  it('réglages des scènes : la préférence du compte arrive dans le store et la copie locale', async () => {
    vi.mocked(getAllUserSettings).mockResolvedValue({
      context: {},
      generation: {
        scene_generation: {
          game_rules: 'Règle du compte',
          system_prompt: null,
          choices: { mode: 'capped', max: 2 },
          max_completion_tokens: 3000,
        },
      },
    })

    await synchronizeUserSettings(writer)

    expect(useSceneGenerationSettingsStore.getState().settings).toEqual({
      gameRules: 'Règle du compte',
      systemPrompt: null,
      choices: { mode: 'capped', max: 2 },
      maxCompletionTokens: 3000,
      intentNotes: false,
    })
    expect(localStorage.getItem(USER_SETTING_STORAGE_KEYS.sceneGeneration)).toContain('Règle du compte')
  })

  it('réglages des scènes : enregistrés pendant la lecture du compte, ils ne sont pas écrasés', async () => {
    let answer: (settings: Awaited<ReturnType<typeof getAllUserSettings>>) => void = () => {}
    vi.mocked(getAllUserSettings).mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)))
    const reading = synchronizeUserSettings(writer)
    await vi.waitFor(() => expect(getAllUserSettings).toHaveBeenCalled())

    await useSceneGenerationSettingsStore
      .getState()
      .save({ ...defaultSceneGenerationSettings(), gameRules: 'Règle nouvelle' })
    answer({ generation: { scene_generation: { game_rules: 'Règle d’avant' } } })
    await reading

    expect(useSceneGenerationSettingsStore.getState().settings.gameRules).toBe('Règle nouvelle')
    expect(localStorage.getItem(USER_SETTING_STORAGE_KEYS.sceneGeneration)).toContain('Règle nouvelle')
  })

  it('réglages des scènes : un autre compte sans préférence ne reprend pas ceux du précédent', async () => {
    localStorage.setItem(SETTINGS_OWNER_STORAGE_KEY, 'autre-compte')
    localStorage.setItem(
      USER_SETTING_STORAGE_KEYS.sceneGeneration,
      JSON.stringify({ game_rules: 'Règle de l’autre', system_prompt: 'Prompt de l’autre', choices: { mode: 'free' }, max_completion_tokens: null }),
    )
    useSceneGenerationSettingsStore.setState({
      settings: { ...defaultSceneGenerationSettings(), gameRules: 'Règle de l’autre', systemPrompt: 'Prompt de l’autre' },
    })
    vi.mocked(getAllUserSettings).mockResolvedValue({ context: {}, generation: {} })

    await synchronizeUserSettings(writer)

    expect(useSceneGenerationSettingsStore.getState().settings).toEqual(defaultSceneGenerationSettings())
    expect(putUserSettingsNamespace).not.toHaveBeenCalledWith(
      'generation',
      expect.objectContaining({ scene_generation: expect.anything() }),
    )
  })

  it('une copie illisible des réglages de contexte n’arrête pas la lecture du compte', async () => {
    localStorage.setItem(USER_SETTING_STORAGE_KEYS.context, '{ coupé')
    vi.mocked(getAllUserSettings).mockResolvedValue({ context: { config: { organization: 'minimal' } } })
    const { useContextConfigStore } = await import('../store/contextConfigStore')

    await synchronizeUserSettings(writer)

    expect(useContextConfigStore.getState().organization).toBe('minimal')
  })
})
