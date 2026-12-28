/**
 * Scène d'exemple livrée avec l'app (story 11.4) : en lecture seule pour tous, administrateur
 * compris ; un compte la copie pour l'écrire. Même identifiant que `services/sample_scene`,
 * comparés par `tests/api/test_sample_scene.py`.
 */
import { normalizeDialogueFilenameKey } from './formatDialogueTitle'

export const SAMPLE_SCENE_ID = 'exemple-passeur-du-gue-7c1f4e2a'

export function isSampleScene(documentId: string | null | undefined): boolean {
  return Boolean(documentId) && normalizeDialogueFilenameKey(documentId ?? '') === SAMPLE_SCENE_ID
}
