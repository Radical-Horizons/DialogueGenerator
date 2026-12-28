/** Ce que le serveur reproche à un enregistrement : champs en faute, et état affiché. */
import type { PutDocumentResponse } from '../../types/documents'
import { getErrorMessage } from '../../types/errors'
import { DELETED_DIALOGUE_MESSAGE, isDeletedDocumentError } from '../../utils/documentSaveErrors'
import {
  blockingDraftReport,
  extractValidationIssuesFromApiError,
  type DocumentFieldError,
  type ExtractedValidationIssues,
} from '../../utils/documentValidationFieldErrors'
import { isNetworkSaveError } from '../../utils/graphSaveStatus'
import { unityNodesFromGraph } from '../../utils/graphSavePayload'
import { useGraphViewStore } from '../graphViewStore'
import type { GraphState, GraphStore } from '../types/graphState'

const issuesIn = (state: GraphState, error: unknown): ExtractedValidationIssues =>
  extractValidationIssuesFromApiError(error, unityNodesFromGraph(state), state.nodes)

/** Brouillon accepté : champs que l'export refuserait, dans la scène envoyée. */
export function draftFieldErrors(sent: GraphState, response: PutDocumentResponse): DocumentFieldError[] {
  return issuesIn(sent, { response: { data: blockingDraftReport(response) } }).fieldErrors
}

/** Marque les champs en faute et montre la première réplique ; sans champ, les marques d'avant partent. */
function applySaveFieldValidationErrors({ getState }: GraphStore, error: unknown): ExtractedValidationIssues {
  const state = getState()
  const issues = issuesIn(state, error)
  const [first] = issues.fieldErrors
  if (!first) {
    state.clearDocumentFieldErrors()
    return issues
  }
  state.setDocumentFieldErrors(issues.fieldErrors)
  if (first.nodeId) {
    state.setSelectedNode(first.nodeId)
    useGraphViewStore.getState().focusNode(first.nodeId)
  }
  return issues
}

const SAVE_FAILED = "La scène n'a pas pu être enregistrée"

/** Enregistrement refusé ou perdu : l'état affiché le dit. */
export function reportSaveError(store: GraphStore, error: unknown): void {
  if (isDeletedDocumentError(error)) {
    store.setState({ isSaving: false, lastSaveError: DELETED_DIALOGUE_MESSAGE, syncStatus: 'error' })
    return
  }
  const { fieldErrors, unmappedMessages } = applySaveFieldValidationErrors(store, error)
  store.setState({
    isSaving: false,
    lastSaveError: fieldErrors.length > 0 ? null : (unmappedMessages[0] ?? getErrorMessage(error, SAVE_FAILED)),
    syncStatus: isNetworkSaveError(error) ? 'offline' : 'error',
  })
}
