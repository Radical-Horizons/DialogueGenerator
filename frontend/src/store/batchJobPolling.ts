/**
 * Polling des jobs batch FR87/FR88 qui survit à un redémarrage serveur.
 *
 * Pendant un déploiement, le backend ne répond plus quelques secondes : sans
 * tolérance, le premier échec réseau arrêtait le polling sur une erreur et le
 * client ne voyait jamais le statut `interrupted` que le serveur relu expose.
 */
import { getErrorMessage } from '../types/errors'


/** Échecs consécutifs tolérés (~45 s avec le délai ci-dessous). */
export const MAX_TRANSIENT_POLL_FAILURES = 30
export const TRANSIENT_POLL_DELAY_MS = 1500

/** Panne passagère (serveur absent, 5xx) : on repoll ; 4xx (404 inclus) est définitif. */
export function isTransientPollError(err: unknown): boolean {
  const status = (err as { response?: { status?: number } })?.response?.status
  return status === undefined || status >= 500
}

/** Le serveur ne connaît plus ce lot : toute autre erreur laisse le lot à reprendre. */
export function isLotForgotten(err: unknown): boolean {
  return (err as { response?: { status?: number } })?.response?.status === 404
}

export function pollErrorMessage(err: unknown, fallback: string): string {
  if (isLotForgotten(err)) {
    return "Lot introuvable : le serveur ne le garde qu'une heure. Relancer le lot."
  }
  return getErrorMessage(err, fallback)
}
