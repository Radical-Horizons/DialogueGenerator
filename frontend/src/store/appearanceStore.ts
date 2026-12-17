/**
 * Apparence de l'interface (story 20.16) : copie locale d'abord, appliquée sur `<html>` avant le
 * premier rendu (`main.tsx`), puis la préférence du compte (`interface.appearance`) à chaque
 * synchronisation. Chaque changement s'applique aussitôt, s'écrit en local, puis part au compte,
 * un envoi à la fois (le dernier réglage arrive le dernier). Invité : local seulement.
 * « Suivre le système » suit `prefers-color-scheme` en direct.
 */
import { create } from 'zustand'
import { putUserSettingsNamespace } from '../api/userSettings'
import { isUserSettingsSyncEligible, subscribeUserSettingsHydration } from '../hooks/useUserSettingsSync'
import type { SettingsSaveState } from '../components/settings/settingsModel'
import { useAuthStore } from './authStore'
import {
  appearanceAttributes,
  applyAppearanceAttributes,
  loadLocalAppearance,
  parseAppearance,
  resolveTheme,
  saveLocalAppearance,
  stepFontSize,
  systemPrefersDark,
  systemPrefersReducedMotion,
  type Appearance,
  type EffectiveTheme,
} from '../utils/appearance'

export const APPEARANCE_SETTING_KEY = 'appearance'

interface AppearanceState {
  appearance: Appearance
  systemDark: boolean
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

function apply(appearance: Appearance, systemDark: boolean): void {
  if (typeof document === 'undefined') return
  applyAppearanceAttributes(document.documentElement, appearanceAttributes(appearance, systemDark))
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
  queued = appearance
  void flushToAccount()
}

const initial = loadLocalAppearance()

export const useAppearanceStore = create<AppearanceState>((set, get) => ({
  appearance: initial,
  systemDark: systemPrefersDark(),
  systemReducedMotion: systemPrefersReducedMotion(),
  saveState: { status: 'idle' },
  update: (patch) => {
    const appearance = parseAppearance({ ...get().appearance, ...patch })
    saveLocalAppearance(appearance)
    set({ appearance })
    apply(appearance, get().systemDark)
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
    apply(appearance, get().systemDark)
  },
}))

/** Avant le premier rendu : la copie locale sur `<html>`, sans flash Nuit → Papier. */
export function applyInitialAppearance(): void {
  const { appearance, systemDark } = useAppearanceStore.getState()
  apply(appearance, systemDark)
}

function watchSystem(query: string, onChange: (matches: boolean) => void): void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
  const list = window.matchMedia(query)
  const listener = (event: MediaQueryListEvent) => onChange(event.matches)
  if (typeof list.addEventListener === 'function') list.addEventListener('change', listener)
  else if (typeof list.addListener === 'function') list.addListener(listener)
}

watchSystem('(prefers-color-scheme: light)', (light) => {
  const systemDark = !light
  useAppearanceStore.setState({ systemDark })
  apply(useAppearanceStore.getState().appearance, systemDark)
})
watchSystem('(prefers-reduced-motion: reduce)', (reduce) => {
  useAppearanceStore.setState({ systemReducedMotion: reduce })
})

subscribeUserSettingsHydration((server) => {
  const value = server.interface?.[APPEARANCE_SETTING_KEY]
  if (value === undefined) {
    // Compte sans préférence : la copie locale (que la synchronisation lui envoie), vidée si elle
    // appartenait à un autre compte — jamais l'apparence de l'autre compte restée en mémoire.
    const appearance = loadLocalAppearance()
    useAppearanceStore.setState({ appearance })
    apply(appearance, useAppearanceStore.getState().systemDark)
    return
  }
  useAppearanceStore.getState().setLocal(parseAppearance(value))
})
