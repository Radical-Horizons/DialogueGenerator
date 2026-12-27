import { failureMessage } from '../../types/errors'
import { toastManager } from '../toastStore'

/** Vérification du graphe ou du lore non aboutie : sans ce message, l'ancien résultat passerait pour le nouveau. */
export function reportFailedCheck(error: unknown): void {
  toastManager.show(failureMessage('Vérification impossible', error), 'error')
}
