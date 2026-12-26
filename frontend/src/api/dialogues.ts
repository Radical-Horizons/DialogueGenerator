/**
 * API client pour la génération de dialogues.
 */
import apiClient from './client'
import type {
  BatchExportRequest,
  BatchExportResponse,
  BatchExportPreviewRequest,
  BatchExportPreviewResponse,
} from '../types/api'
import type { ValidateSchemaResponse, ExportPreviewResponse } from '../types/graph'

/**
 * Valide un document persisté contre le schéma Unity (Story 5.3 / FR51).
 */
export async function validateDocumentSchema(documentId: string): Promise<ValidateSchemaResponse> {
  const response = await apiClient.post<ValidateSchemaResponse>(
    `/api/v1/dialogues/${encodeURIComponent(documentId)}/validate-schema`,
  )
  return response.data
}

/**
 * Export batch de dialogues persistés vers Unity JSON (Story 5.2).
 */
export async function batchExportUnityDialogues(
  request: BatchExportRequest,
  signal?: AbortSignal,
): Promise<BatchExportResponse> {
  const response = await apiClient.post<BatchExportResponse>(
    '/api/v1/dialogues/batch-export',
    request,
    { signal },
  )
  return response.data
}

/**
 * Preview export batch bibliothèque (Story 5.5 / FR53).
 */
export async function batchPreviewUnityDialogues(
  request: BatchExportPreviewRequest,
  signal?: AbortSignal,
): Promise<BatchExportPreviewResponse> {
  const response = await apiClient.post<BatchExportPreviewResponse>(
    '/api/v1/dialogues/batch-preview-export',
    request,
    { signal },
  )
  return response.data
}

/**
 * Preview export d'un dialogue persisté (Story 5.5 / FR53).
 */
export async function previewUnityDialogueExport(
  documentId: string,
  signal?: AbortSignal,
): Promise<ExportPreviewResponse> {
  const response = await apiClient.get<ExportPreviewResponse>(
    `/api/v1/dialogues/${encodeURIComponent(documentId)}/preview-export`,
    { signal },
  )
  return response.data
}

export interface BatchDownloadRequest {
  filenames: string[]
  compression?: 'store' | 'deflate'
  filename_strategy?: 'preserve' | 'slug'
}

/**
 * Télécharge une archive ZIP des fichiers exportés (Story 5.4 / FR52).
 */
export async function batchDownloadUnityDialogues(
  request: BatchDownloadRequest,
  signal?: AbortSignal,
): Promise<Blob> {
  const response = await apiClient.post<Blob>(
    '/api/v1/dialogues/batch-download',
    request,
    { responseType: 'blob', signal },
  )
  return response.data
}

/**
 * Télécharge un dialogue Unity exporté sur disque (Story 5.4 / FR52).
 */
export async function downloadUnityDialogue(documentId: string, signal?: AbortSignal): Promise<Blob> {
  const response = await apiClient.get<Blob>(
    `/api/v1/dialogues/${encodeURIComponent(documentId)}/download`,
    { responseType: 'blob', signal },
  )
  return response.data
}
