/**
 * Apparence de l'interface (story 20.16) : copie locale d'abord, appliquée sur `<html>` avant le
 * premier rendu (`main.tsx`), puis la préférence du compte (`interface.appearance`) à chaque
 * synchronisation. Chaque changement s'applique aussitôt, s'écrit en local, puis part au compte,
 * un envoi à la fois (le dernier réglage arrive le dernier). Invité : local seulement.
 * « Suivre le système » suit `prefers-color-scheme` et `prefers-contrast` en direct.
 */
import { create } from 'zustand'
import { putUserSettingsNamespace } from '../api/userSettings'
import { isUserSettingsSyncEligible, noteUserSettingSaved, subscribeUserSettingsHydration } from '../utils/userSettingsSync'
import type { SettingsSaveState } from '../utils/settingsModel'
import { useAuthStore } from './authStore'
import {
  appearanceAttributes,
  HIGH_CONTRAST_QUERY,
  applyAppearanceAttributes,
  loadLocalAppearance,
  parseAppearance,
  resolveTheme,
  saveLocalAppearance,
  stepFontSize,
  systemPrefersDark,
  systemPrefersHighContrast,
  systemPrefersReducedMotion,
  type Appearance,
  type EffectiveTheme,
} from '../utils/appearance'

export const APPEARANCE_SETTING_KEY = 'appearance'

interface AppearanceState {
  appearance: Appearance
  systemDark: boolean
  systemHighContrast: boolean
  systemReducedMotion: boolean
  saveState: SettingsSaveState
  /** Change un ou plusieurs réglages : appliqué, copie locale, puis compte. */
  update: (patch: Partial<Appearance>) => void
  /** A− / A+ (barre de vue du Script) : sans effet à la borne. */
  stepFontSize: (delta: -1 | 1) => void
  /** Remplace l'apparence sans rien envoyer (préférence du compte reçue). */
  setLocal: (appearance: Appearance) => void
}

export function effectiveTheme(state: Pick<AppearanceState, 'appearance' | 'systemDark'>): EffectiveTheme {
  return resolveTheme(state.appearance.theme, state.systemDark)
}

/** Pose sur `<html>` l'apparence et la préférence système que tient le store. */
function applyCurrent(): void {
  if (typeof document === 'undefined') return
  const { appearance, systemDark, systemHighContrast } = useAppearanceStore.getState()
  applyAppearanceAttributes(
    document.documentElement,
    appearanceAttributes(appearance, { dark: systemDark, highContrast: systemHighContrast }),
  )
}

/** Envois au compte : un seul à la fois ; un réglage arrivé pendant l'envoi part juste après. */
let sending = false
let queued: Appearance | null = null

async function flushToAccount(): Promise<void> {
  if (sending) return
  sending = true
  try {
    while (queued) {
      const value = queued
      queued = null
      useAppearanceStore.setState({ saveState: { status: 'saving' } })
      try {
        await putUserSettingsNamespace('interface', { [APPEARANCE_SETTING_KEY]: value })
        if (!queued) useAppearanceStore.setState({ saveState: { status: 'saved', at: new Date() } })
      } catch {
        // Le réglage reste appliqué et gardé en local ; le prochain changement retentera.
        if (!queued) useAppearanceStore.setState({ saveState: { status: 'error', reason: 'APPARENCE GARDÉE SUR CE POSTE' } })
      }
    }
  } finally {
    sending = false
  }
}

function sendToAccount(appearance: Appearance): void {
  if (!isUserSettingsSyncEligible(useAuthStore.getState().user)) return
  noteUserSettingSaved('interface', APPEARANCE_SETTING_KEY)
  queued = appearance
  void flushToAccount()
}

const initial = loadLocalAppearance()

export const useAppearanceStore = create<AppearanceState>((set, get) => ({
  appearance: initial,
  systemDark: systemPrefersDark(),
  systemHighContrast: systemPrefersHighContrast(),
  systemReducedMotion: systemPrefersReducedMotion(),
  saveState: { status: 'idle' },
  update: (patch) => {
    const appearance = parseAppearance({ ...get().appearance, ...patch })
    saveLocalAppearance(appearance)
    set({ appearance })
    applyCurrent()
    sendToAccount(appearance)
  },
  stepFontSize: (delta) => {
    const current = get().appearance.fontSize
    const next = stepFontSize(current, delta)
    if (next !== current) get().update({ fontSize: next })
  },
  setLocal: (appearance) => {
    saveLocalAppearance(appearance)
    set({ appearance })
    applyCurrent()
  },
}))

/** Avant le premier rendu : la copie locale sur `<html>`, sans flash Nuit → Papier. */
export function applyInitialAppearance(): void {
  applyCurrent()
}

function watchSystem(query: string, onChange: (matches: boolean) => void): void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
  const list = window.matchMedia(query)
  const listener = (event: MediaQueryListEvent) => onChange(event.matches)
  if (typeof list.addEventListener === 'function') list.addEventListener('change', listener)
  else if (typeof list.addListener === 'function') list.addListener(listener)
}

watchSystem('(prefers-color-scheme: light)', (light) => {
  useAppearanceStore.setState({ systemDark: !light })
  applyCurrent()
})
watchSystem(HIGH_CONTRAST_QUERY, (systemHighContrast) => {
  useAppearanceStore.setState({ systemHighContrast })
  applyCurrent()
})
watchSystem('(prefers-reduced-motion: reduce)', (reduce) => {
  useAppearanceStore.setState({ systemReducedMotion: reduce })
})

subscribeUserSettingsHydration((server) => {
  const value = server.interface?.[APPEARANCE_SETTING_KEY]
  if (value === undefined) {
    // Compte sans préférence, ou réglage changé pendant la lecture : la copie locale (que la
    // synchronisation lui envoie), vidée si elle appartenait à un autre compte — jamais
    // l'apparence de l'autre compte restée en mémoire.
    const appearance = loadLocalAppearance()
    useAppearanceStore.setState({ appearance })
    applyCurrent()
    return
  }
  useAppearanceStore.getState().setLocal(parseAppearance(value))
})
