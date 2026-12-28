/**
 * Groupe EXEMPLE de l'Accueil, affiché ou masqué (story 11.4) : préférence du compte
 * (`interface.sample_scene`), gardée aussi sur ce poste.
 */
import { create } from 'zustand'
import { putUserSettingsNamespace } from '../api/userSettings'
import type { SettingsSaveState } from '../utils/settingsModel'
import { safeStorage } from '../utils/safeStorage'
import { USER_SETTING_STORAGE_KEYS } from '../utils/userSettingsRegistry'
import { noteUserSettingSaved, subscribeUserSettingsHydration } from '../utils/userSettingsSync'

export const SAMPLE_SCENE_SETTING_KEY = 'sample_scene'

interface SampleSceneState {
  hidden: boolean
  saveState: SettingsSaveState
  setHidden: (hidden: boolean) => void
}

function readHidden(value: unknown): boolean {
  return (value as { hidden?: unknown } | null | undefined)?.hidden === true
}

function loadLocalHidden(): boolean {
  try {
    return readHidden(JSON.parse(safeStorage.getItem(USER_SETTING_STORAGE_KEYS.sampleScene) ?? 'null'))
  } catch {
    return false
  }
}

function saveLocalHidden(hidden: boolean): void {
  safeStorage.setItem(USER_SETTING_STORAGE_KEYS.sampleScene, JSON.stringify({ hidden }))
}

/** Envois au compte, un à la fois : le dernier choix arrive toujours le dernier. */
let saveChain: Promise<unknown> = Promise.resolve()

export const useSampleSceneStore = create<SampleSceneState>((set, get) => ({
  hidden: loadLocalHidden(),
  saveState: { status: 'idle' },
  setHidden: (hidden) => {
    saveLocalHidden(hidden)
    set({ hidden, saveState: { status: 'saving' } })
    noteUserSettingSaved('interface', SAMPLE_SCENE_SETTING_KEY)
    saveChain = saveChain
      .then(() => putUserSettingsNamespace('interface', { [SAMPLE_SCENE_SETTING_KEY]: { hidden } }))
      .then(
        () => {
          if (get().hidden === hidden) set({ saveState: { status: 'saved', at: new Date() } })
        },
        () => {
          // Le choix reste appliqué et gardé sur ce poste ; le prochain changement retentera.
          if (get().hidden === hidden) set({ saveState: { status: 'error', reason: 'RÉGLAGE GARDÉ SUR CE POSTE' } })
        },
      )
  },
}))

subscribeUserSettingsHydration((server) => {
  const value = server.interface?.[SAMPLE_SCENE_SETTING_KEY]
  const hidden = value === undefined ? loadLocalHidden() : readHidden(value)
  if (value !== undefined) saveLocalHidden(hidden)
  useSampleSceneStore.setState({ hidden })
})
