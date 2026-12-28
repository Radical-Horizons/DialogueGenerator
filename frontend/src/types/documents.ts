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
  /** `saveId` de l'enregistrement qui a écrit cette révision, s'il s'est nommé. */
  saveId?: string | null
  /** Révision posée quand la scène est revenue d'une sauvegarde ; absente si elle ne l'a jamais été. */
  recoveredRevision?: number | null
  /** Dernière révision d'avant la récupération dont la scène descend. */
  recoveredFromRevision?: number | null
}

export interface PutDocumentRequest {
  document: Record<string, unknown>
  revision: number
  validationMode?: 'draft' | 'export'
  createOnly?: boolean
  /** Le document a été lu sur le serveur : supprimé entre-temps → 404, jamais recréé. */
  mustExist?: boolean
  /** Ce qui remplace l'état du serveur, qu'il garde alors comme version de la scène (10.5). */
  versionOrigin?: 'lot' | 'rename' | 'restore' | 'merge' | 'conflict' | 'recovery'
  /** Nom de cet enregistrement : au 409, le client reconnaît un envoi dont la réponse s'est perdue. */
  saveId?: string
  /** Enregistrement encore sans réponse dont `revision` devine le résultat ; 409 si un autre l'a écrite. */
  afterSaveId?: string
  /** Scène remise entière à la place d'une sauvegarde : la révision d'avant la récupération d'où elle part. */
  recoveredFromRevision?: number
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

export interface CopySceneResponse {
  documentId: string
  title: string
}
