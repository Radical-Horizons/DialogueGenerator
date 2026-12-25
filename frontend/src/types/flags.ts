/**
 * Types TypeScript pour les flags in-game.
 */

// Union type pour les valeurs de flags
export type FlagValue = boolean | number | string

export interface FlagDefinition {
  id: string
  type: 'bool' | 'int' | 'float' | 'string'
  category: string
  label: string
  description?: string
  defaultValue: string
  defaultValueParsed?: boolean | number | string  // Valeur parsée selon le type
  tags: string[]
  isFavorite: boolean
  /** Type fonctionnel FR89 (catalogue enrichi). */
  semanticType?: string
  scope?: string
  minValue?: boolean | number | string
  maxValue?: boolean | number | string
  enumValues?: string[]
}

export interface FlagsCatalogResponse {
  flags: FlagDefinition[]
  total: number
}
