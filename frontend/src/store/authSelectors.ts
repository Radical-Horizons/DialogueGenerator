/**
 * Lecture seule de l'invité : sans compte authentifié (invité, ou session pas encore ouverte),
 * rien ne s'écrit. Un seul sélecteur pour tous les écrans qui en dépendent. Hors d'`authStore`
 * pour que les tests qui remplacent ce store par un objet gardent le même calcul.
 */
import type { AuthState } from './authStore'

export function selectIsGuest(state: Pick<AuthState, 'isAuthenticated' | 'user'>): boolean {
  return !(state.isAuthenticated && state.user && state.user.role !== 'guest')
}

/** Les routes réservées à l'administrateur refusent aussi un administrateur désactivé. */
export function selectIsActiveAdmin({ user }: Pick<AuthState, 'user'>): boolean {
  return user?.role === 'admin' && user.is_active
}
