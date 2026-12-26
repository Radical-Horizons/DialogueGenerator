/**
 * Rendu Unity du dialogue ouvert. Le jeu reçoit le fichier que le serveur tire du document
 * enregistré : valider, montrer et livrer partent tous de lui, jamais du graphe affiché, qui n'en
 * est qu'une reconstruction.
 */
import { previewUnityDialogueExport, validateDocumentSchema } from '../../api/dialogues'
import type { ExportPreviewResponse, ValidateSchemaResponse } from '../../types/graph'
import { useAuthStore } from '../authStore'
import { useGraphStore } from '../graphStore'
import { saveGraphBeforeLeaving } from './saveGraphBeforeLeaving'

/**
 * Le dernier texte écrit rejoint d'abord le fichier. Invité ou dialogue en lecture seule : rien à
 * enregistrer, le rendu part du document tel qu'il est.
 */
export async function savePendingText(): Promise<void> {
  const readOnly =
    useGraphStore.getState().canEditDocument === false || useAuthStore.getState().user?.role === 'guest'
  if (!readOnly) await saveGraphBeforeLeaving()
}

async function savedDialogueId(): Promise<string> {
  const { documentId } = useGraphStore.getState()
  if (!documentId) throw new Error('Aucun dialogue ouvert')
  await savePendingText()
  return documentId
}

/** Texte exact du fichier livré et verdict du schéma sur ce texte. */
export async function renderSavedDialogue(): Promise<ExportPreviewResponse> {
  return previewUnityDialogueExport(await savedDialogueId())
}

/** Verdict seul : le même, sur le même rendu. */
export async function validateSavedDialogue(): Promise<ValidateSchemaResponse> {
  return validateDocumentSchema(await savedDialogueId())
}
