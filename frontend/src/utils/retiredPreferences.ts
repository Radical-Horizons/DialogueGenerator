/** Clés locales de réglages retirés de l'app : le navigateur qui les a gardées les perd au démarrage. */
const RETIRED_STORAGE_KEYS = ['ui.legacyInspector', 'generation_draft', 'llm-provider'] as const

export function forgetRetiredPreferences(): void {
  try {
    for (const key of RETIRED_STORAGE_KEYS) window.localStorage.removeItem(key)
  } catch {
    // Stockage indisponible : rien n'y est gardé.
  }
}
