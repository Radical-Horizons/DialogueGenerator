/** Champs des fiches du GDD qu'une génération peut envoyer, tels que le serveur les décrit. */

export interface FieldInfo {
  path: string
  label: string
  type: string
  depth: number
  frequency: number
  suggested: boolean
  category?: string | null
  importance?: string | null
  /** API / JSON peuvent renvoyer des booléens ou des chaînes `"true"`. */
  is_metadata?: boolean | string
  is_essential?: boolean | string
  /** Le champ n'apparaît que dans une seule fiche. */
  is_unique?: boolean
  /** Le champ est cité dans `context_config.json`. */
  is_in_config?: boolean
  /** Le champ existe réellement dans les données GDD. */
  is_valid?: boolean
}

export interface ContextFieldsResponse {
  element_type: string
  fields: Record<string, FieldInfo>
  total: number
  /** Nom de la fiche → chemin → libellé. */
  unique_fields_by_item?: Record<string, Record<string, string>>
}

export interface ContextFieldSuggestionsResponse {
  element_type: string
  context?: string | null
  suggested_fields: string[]
}

export interface ContextPreviewResponse {
  preview: string
  tokens: number
}
