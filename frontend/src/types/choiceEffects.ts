/**
 * Effets catalogue sur choix (Story 9.3) — aligné sur dialogue-format.schema.json + API Pydantic.
 */

export type CounterAdjustOperator = '=' | '+=' | '-='

export interface SetBoolEffect {
  kind: 'set_bool'
  flagId: string
  value: boolean
}

export interface AdjustCounterEffect {
  kind: 'adjust_counter'
  flagId: string
  operator: CounterAdjustOperator
  value: number
}

export interface SetEnumEffect {
  kind: 'set_enum'
  flagId: string
  value: string
}

export interface ReputationDeltaEffect {
  kind: 'reputation_delta'
  axisId: string
  factionId: string
  delta: number
}

export interface ReputationDeltaEffectFr94 {
  kind: 'reputation_delta_fr94'
  heroineId: string
  target: {
    kind: 'heroine' | 'npc' | 'community'
    id: string
  }
  axis: 'Admiration' | 'Prestige' | 'Crainte'
  delta: number
}

export type ChoiceEffect =
  | SetBoolEffect
  | AdjustCounterEffect
  | SetEnumEffect
  | ReputationDeltaEffect
  | ReputationDeltaEffectFr94

/** Effets que l'éditeur sait écrire ; ceux du FR94 viennent d'ailleurs et ne sont lus qu'à l'exécution. */
export type ChoiceEffectAtom = Exclude<ChoiceEffect, ReputationDeltaEffectFr94>
