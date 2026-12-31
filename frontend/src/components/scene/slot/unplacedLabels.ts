/** Libellés des textes reçus sans place (story 20.29). */
import type { UnplacedReason } from '../../../store/receivedTexts'

export const UNPLACED_LABELS = {
  title: (n: number) => `${n > 1 ? 'TEXTES REÇUS' : 'TEXTE REÇU'} SANS PLACE · ${n}`,
  reasons: {
    target: 'Réponse supprimée ou reliée ailleurs.',
    gone: 'Réplique retirée.',
    full: 'La réplique a déjà quatre options.',
    closed: 'Option rejetée, puis reprise après la validation ou le départ de la réplique.',
    request: 'La réplique n’a pas pu être ajoutée à la scène.',
  } satisfies Record<UnplacedReason, string>,
  copy: 'Copier',
  copied: 'Copié',
  copyFailed: 'Copie refusée par le navigateur : sélectionner le texte.',
  dismiss: 'Écarter',
}
