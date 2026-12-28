/** Ce qu'une génération annonce au lecteur d'écran : son début et sa fin, jamais les morceaux reçus. */
import { announce } from '../announcerStore'
import type { SlotRuntime } from './runtime'

/** Les 4 issues d'une réponse partent d'un seul geste : un seul début. */
export function announceStart(runtime: SlotRuntime, key: string, runId?: number): void {
  if (runtime.relaunching.has(key)) return
  const group = runId === undefined ? undefined : runtime.groups.get(runId)
  if (group?.announced) return
  if (group) group.announced = true
  announce('Génération en cours', 'generation')
}

export const announceReceived = (): void => announce('Réplique générée', 'generation')

export const announceStopped = (): void => announce('Génération interrompue', 'generation')

export const announceFailure = (reason: string): void =>
  announce(`Échec de la génération : ${reason}`, 'generation', { urgent: true })

/** Plafond lu à l'ouverture d'un emplacement ; après un refus du serveur, l'échec l'a déjà dit. */
export const announceBudgetReached = (): void => announce('Budget mensuel atteint', 'generation')

/** Demande retenue ou refusée avant tout appel : la phrase affichée dans l'emplacement. */
export const announceRefusal = (reason: string): void => announce(reason, 'generation')
