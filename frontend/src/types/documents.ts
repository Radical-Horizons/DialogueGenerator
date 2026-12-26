/**
 * Types pour l'API documents (GET/PUT document et layout).
 * Alignés sur api/schemas/documents.py (Story 16.2, 16.3).
 */

export interface DialogueCapabilities {
  can_read: boolean
  can_edit: boolean
  can_delete: boolean
  is_owner: boolean
}

export interface DocumentGetResponse {
  document: Record<string, unknown>
  schemaVersion: string
  revision: number
  capabilities?: DialogueCapabilities | null
}

export interface PutDocumentRequest {
  document: Record<string, unknown>
  revision: number
  validationMode?: 'draft' | 'export'
  createOnly?: boolean
  /** Le document a été lu sur le serveur : supprimé entre-temps → 404, jamais recréé. */
  mustExist?: boolean
  /** Ce qui remplace l'état du serveur, qu'il garde alors comme version de la scène (10.5). */
  versionOrigin?: 'lot' | 'rename' | 'restore'
}

export interface PutDocumentResponse {
  revision: number
  validationReport?: Array<{ code: string; message: string; path: string }>
  flagThresholdWarnings?: string[]
}

export interface LayoutGetResponse {
  layout: Record<string, unknown>
  revision: number
}

export interface PutLayoutRequest {
  layout: Record<string, unknown>
  revision: number
}

export interface PutLayoutResponse {
  revision: number
}
