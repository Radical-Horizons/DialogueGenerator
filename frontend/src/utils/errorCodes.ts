/** Codes d'erreur de l'API sur lesquels le front décide ; le texte d'une erreur ne sert qu'à l'écran. */
import { readApiError } from '../types/errors'

/** Le serveur ne peut plus lire ni écrire le dossier des scènes. */
export const SCENES_FOLDER_UNAVAILABLE = 'SCENES_FOLDER_UNAVAILABLE'
/** La réplique n'a aucune suite à écrire : rien n'a été demandé au modèle. */
export const NOTHING_TO_GENERATE = 'NOTHING_TO_GENERATE'

export function hasErrorCode(error: unknown, code: string): boolean {
  return readApiError(error).code === code
}
