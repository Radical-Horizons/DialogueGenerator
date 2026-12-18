/**
 * Renommer une mécanique (story 20.19 lot B) : `POST /api/v1/mechanics/rename/preview` puis
 * `POST /api/v1/mechanics/rename`. Le document ouvert (`exclude_document_id`) n'est jamais écrit
 * par le serveur : le front le renomme dans son store.
 */
import apiClient from './client'
import type { MechanicKind, MechanicOccurrence } from '../utils/mechanicsOccurrences'

export interface MechanicRenameRequest {
  kind: MechanicKind
  from: string
  to: string
  scope: 'document' | 'all'
  document_id: string | null
  exclude_document_id: string | null
}

export interface MechanicRenameDocumentPreview {
  document_id: string
  title: string
  count: number
  revision: number
  writable: boolean
  occurrences: MechanicOccurrence[]
}

export interface MechanicRenamePreview {
  kind: MechanicKind
  source: string
  target: string
  documents: MechanicRenameDocumentPreview[]
  total: number
}

export type MechanicRenameStatus = 'renamed' | 'conflict' | 'forbidden' | 'unchanged' | 'missing'

export interface MechanicRenameResult {
  document_id: string
  title: string
  status: MechanicRenameStatus
  count: number
  revision: number | null
}

export interface MechanicRenameApplied {
  kind: MechanicKind
  source: string
  target: string
  results: MechanicRenameResult[]
  renamed_count: number
  renamed_documents: number
}

export async function previewMechanicRename(body: MechanicRenameRequest): Promise<MechanicRenamePreview> {
  const response = await apiClient.post<MechanicRenamePreview>('/api/v1/mechanics/rename/preview', body)
  return response.data
}

export async function applyMechanicRename(
  body: MechanicRenameRequest & { revisions: Record<string, number> },
): Promise<MechanicRenameApplied> {
  const response = await apiClient.post<MechanicRenameApplied>('/api/v1/mechanics/rename', body)
  return response.data
}
