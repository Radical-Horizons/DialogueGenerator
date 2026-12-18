/**
 * Client du journal d'édition (story 20.17, A12) : `GET/PUT /api/v1/documents/{id}/journal`.
 * Sa révision est la sienne : l'écrire ne touche jamais à celle du document. 409 = révision
 * périmée, le corps porte le journal et la révision du serveur.
 */
import apiClient from './client'
import { API_TIMEOUTS } from '../constants'
import { putKeepalive } from './documents'
import type {
  EditJournalGetResponse,
  PutEditJournalRequest,
  PutEditJournalResponse,
} from '../types/editJournal'

const journalPath = (documentId: string) => `/api/v1/documents/${encodeURIComponent(documentId)}/journal`

/** Journal du document ; absent = `{entries: {}}` à la révision 1. */
export async function getEditJournal(documentId: string): Promise<EditJournalGetResponse> {
  const response = await apiClient.get<EditJournalGetResponse>(journalPath(documentId), {
    timeout: API_TIMEOUTS.DOCUMENT_IO,
  })
  return response.data
}

export async function putEditJournal(
  documentId: string,
  body: PutEditJournalRequest,
): Promise<PutEditJournalResponse> {
  const response = await apiClient.put<PutEditJournalResponse>(journalPath(documentId), body, {
    timeout: API_TIMEOUTS.DOCUMENT_IO,
  })
  return response.data
}

/** {@link putEditJournal} qui survit au déchargement de la page ; `null` si le corps est trop gros. */
export function putEditJournalKeepalive(
  documentId: string,
  body: PutEditJournalRequest,
): Promise<PutEditJournalResponse | null> {
  return putKeepalive<PutEditJournalResponse>(journalPath(documentId), body)
}
