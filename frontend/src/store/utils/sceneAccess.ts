/** Droit d'écrire dans la scène ouverte, hors des composants (eux : `hooks/useSceneReadOnly.ts`). */
import { useAuthStore } from '../authStore'
import type { GraphState } from '../types/graphState'

/** Invité, ou scène en lecture seule : rien de ce qui y change ne sera enregistré. */
export function isSceneReadOnly({ canEditDocument }: Pick<GraphState, 'canEditDocument'>): boolean {
  return canEditDocument === false || useAuthStore.getState().user?.role === 'guest'
}
