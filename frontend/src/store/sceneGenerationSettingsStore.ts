/**
 * Réglages de génération des scènes en mémoire (story 20.27 lot C). Copie locale au démarrage,
 * puis la préférence du compte à chaque synchronisation (`utils/userSettingsSync.ts`).
 */
import { create } from 'zustand'
import { putUserSettingsNamespace } from '../api/userSettings'
import { noteUserSettingSaved, subscribeUserSettingsHydration } from '../utils/userSettingsSync'
import {
  loadLocalSceneGenerationSettings,
  parseSceneGenerationSettings,
  saveLocalSceneGenerationSettings,
  toStoredSceneGenerationSettings,
  type SceneGenerationSettings,
} from '../utils/sceneGenerationSettings'

export const SCENE_GENERATION_SETTING_KEY = 'scene_generation'

interface SceneGenerationSettingsState {
  settings: SceneGenerationSettings
  /** Remplace les réglages en mémoire et dans la copie locale, sans rien envoyer. */
  setLocal: (settings: SceneGenerationSettings) => void
  /**
   * Enregistre au compte. La copie locale est écrite avant l'envoi : un échec ne perd rien,
   * et l'appelant le dit (NON ENREGISTRÉ).
   */
  save: (settings: SceneGenerationSettings) => Promise<void>
}

/** Envois au compte, un à la fois : le dernier enregistrement arrive toujours le dernier. */
let saveChain: Promise<unknown> = Promise.resolve()

export const useSceneGenerationSettingsStore = create<SceneGenerationSettingsState>((set) => ({
  settings: loadLocalSceneGenerationSettings(),
  setLocal: (settings) => {
    saveLocalSceneGenerationSettings(settings)
    set({ settings })
  },
  save: (settings) => {
    saveLocalSceneGenerationSettings(settings)
    set({ settings })
    noteUserSettingSaved('generation', SCENE_GENERATION_SETTING_KEY)
    const stored = toStoredSceneGenerationSettings(settings)
    const sent = saveChain.then(() =>
      putUserSettingsNamespace('generation', { [SCENE_GENERATION_SETTING_KEY]: stored }),
    )
    saveChain = sent.catch(() => undefined)
    return sent.then(() => undefined)
  },
}))

subscribeUserSettingsHydration((server) => {
  const value = server.generation?.[SCENE_GENERATION_SETTING_KEY]
  if (value === undefined) {
    // Compte sans préférence, ou réglages enregistrés pendant la lecture : la copie locale, que la
    // synchronisation a vidée si elle
    // appartenait à un autre compte (jamais les réglages de l'autre compte restés en mémoire).
    useSceneGenerationSettingsStore.setState({ settings: loadLocalSceneGenerationSettings() })
    return
  }
  useSceneGenerationSettingsStore.getState().setLocal(parseSceneGenerationSettings(value))
})
