/**
 * Types TypeScript pour les flags in-game.
 */

export interface FlagDefinition {
  id: string
  type: 'bool' | 'int' | 'float' | 'string'
  category: string
  label: string
  description?: string | null
  defaultValue: string
  defaultValueParsed?: boolean | number | string | null  // Valeur parsée selon le type
  tags: string[]
  isFavorite: boolean
  /** Type fonctionnel FR89 (catalogue enrichi). */
  semanticType?: string | null
  scope?: string | null
  minValue?: boolean | number | string | null
  maxValue?: boolean | number | string | null
  enumValues?: string[]
  /** Présent dans `FlagCatalog.csv` ; sinon le jeu ne le connaît pas encore. */
  inUnity?: boolean
}

export interface FlagsCatalogResponse {
  flags: FlagDefinition[]
  total: number
}
