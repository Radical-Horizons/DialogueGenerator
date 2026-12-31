/**
 * Client API de l'ouverture d'une scène aux invités.
 */
import apiClient from './client'
import { API_TIMEOUTS } from '../constants'

export interface DialoguePermissions {
  /** Propriétaire ou administrateur : peut changer l'ouverture. */
  can_manage: boolean
  /** Ouverte à tout visiteur du site, sans compte. */
  guest_visible: boolean
}

export async function getDialoguePermissions(
  documentId: string
): Promise<DialoguePermissions> {
  const response = await apiClient.get<DialoguePermissions>(
    `/api/v1/dialogues/${encodeURIComponent(documentId)}/permissions`,
    { timeout: API_TIMEOUTS.DOCUMENT_IO }
  )
  return response.data
}

/** Ouvre la scène aux invités, ou la referme (propriétaire ou administrateur). */
export async function putGuestVisibility(
  documentId: string,
  visible: boolean
): Promise<DialoguePermissions> {
  const response = await apiClient.put<DialoguePermissions>(
    `/api/v1/dialogues/${encodeURIComponent(documentId)}/guest-visibility`,
    { visible },
    { timeout: API_TIMEOUTS.DOCUMENT_IO }
  )
  return response.data
}
