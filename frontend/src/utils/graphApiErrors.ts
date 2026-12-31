/** Refus et pannes de l'export Unity : mêmes phrases depuis Santé, Actions et l'Accueil. */
import { failureMessage, isServerSilent, readApiError } from '../types/errors'
import type { SchemaValidationIssue, ValidateSchemaResponse } from '../types/graph'
import { SCENES_FOLDER_UNAVAILABLE, hasErrorCode } from './errorCodes'

export const EMPTY_SCENE_EXPORT_MESSAGE = "Scène vide : écrire au moins une réplique avant d'exporter."

/** Le schéma refuse la scène : ses erreurs sont listées à côté. */
export function exportRefusedMessage(errorCount: number): string {
  return `Export refusé : ${errorCount} erreur${errorCount > 1 ? 's' : ''} à corriger, listée${errorCount > 1 ? 's' : ''} dans le panneau.`
}

/** Panne d'un export ou d'une vérification (« Export impossible : … ») : le geste est « Réessayer », à côté. */
export function exportFailureMessage(what: string, error: unknown): string {
  return isScenesFolderUnavailable(error)
    ? `${what} : le serveur n'accède plus au dossier des scènes. Si l'erreur revient, prévenir l'administrateur.`
    : failureMessage(what, error)
}

/** Panne du serveur, pas un refus de la scène : le lot s'arrête, « Réessayer » reprend les scènes restantes. */
export function stopsExportBatch(error: unknown): boolean {
  const { status } = readApiError(error)
  return isScenesFolderUnavailable(error) || isServerSilent(error) || status === 502 || status === 503 || status === 504
}

/** Aucune scène ne se lit ni ne s'écrit. */
export function isScenesFolderUnavailable(error: unknown): boolean {
  return hasErrorCode(error, SCENES_FOLDER_UNAVAILABLE)
}

/** Constats d'une scène, avec son identifiant quand l'écran en montre plusieurs (Accueil). */
export function issuesOfScene(issues: SchemaValidationIssue[], documentId?: string): SchemaValidationIssue[] {
  return documentId ? issues.map((issue) => ({ ...issue, document_id: documentId })) : issues
}

/** Erreurs d'un verdict, avec leur réplique quand le serveur la donne. */
export function schemaIssues(
  { errors, structured_errors }: Pick<ValidateSchemaResponse, 'errors' | 'structured_errors'>,
  documentId?: string,
): SchemaValidationIssue[] {
  const issues = structured_errors?.length
    ? structured_errors
    : errors.map((message) => ({ code: 'validation_error', message }))
  return issuesOfScene(issues, documentId)
}

/** Erreurs de schéma d'un export refusé par le serveur ; `null` : panne, ou autre refus. */
export function refusedExportIssues(error: unknown): SchemaValidationIssue[] | null {
  const { validation_errors, structured_errors } = readApiError(error).details ?? {}
  const messages = Array.isArray(validation_errors)
    ? validation_errors.filter((e): e is string => typeof e === 'string' && e.length > 0)
    : []
  const structured = Array.isArray(structured_errors) ? (structured_errors as SchemaValidationIssue[]) : []
  const issues = schemaIssues({ errors: messages, structured_errors: structured })
  return issues.length > 0 ? issues : null
}
