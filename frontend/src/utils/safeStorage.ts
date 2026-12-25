/**
 * `localStorage` pour ce qui se lit au chargement d'un module ou à l'ouverture de l'app : un
 * navigateur qui refuse le stockage ne doit pas l'empêcher de démarrer. Ce qui n'a pas pu être
 * écrit vaut pour la session, et l'emporte sur l'ancienne valeur restée dans le navigateur.
 */
const sessionOnly = new Map<string, string>()

export const safeStorage = {
  getItem(key: string): string | null {
    const kept = sessionOnly.get(key)
    if (kept !== undefined) return kept
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  },
  setItem(key: string, value: string): void {
    try {
      localStorage.setItem(key, value)
      sessionOnly.delete(key)
    } catch {
      sessionOnly.set(key, value)
    }
  },
  removeItem(key: string): void {
    sessionOnly.delete(key)
    try {
      localStorage.removeItem(key)
    } catch {
      // Stockage refusé : rien n'y est gardé.
    }
  },
}
