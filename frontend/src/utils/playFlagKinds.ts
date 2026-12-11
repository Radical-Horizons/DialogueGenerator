/**
 * Nature d'un flag dans la vue Jouer (story 20.24, lot C) : case du rail (booléen), compteur borné
 * par le catalogue, énumération ou texte. La liaison du dialogue l'emporte sur le catalogue, qui
 * l'emporte sur la valeur courante.
 */
import type { DialogueFlagBinding } from '../types/dialogueFlags'
import type { FlagDefinition } from '../types/flags'

export type PlayFlagKind = 'bool' | 'compteur' | 'enum' | 'texte'

export function classifyPlayFlag(
  value: boolean | number | string | undefined,
  binding: Pick<DialogueFlagBinding, 'type'> | undefined,
  meta: Pick<FlagDefinition, 'type' | 'semanticType' | 'enumValues'> | undefined,
): PlayFlagKind {
  if (binding?.type === 'bool') return 'bool'
  if (binding?.type === 'compteur') return 'compteur'
  if (binding?.type === 'enum') return 'enum'
  if (meta?.semanticType === 'bool') return 'bool'
  if (meta?.semanticType === 'compteur') return 'compteur'
  if (meta?.semanticType === 'enum' || (meta?.enumValues?.length ?? 0) > 0) return 'enum'
  if (meta?.type === 'bool') return 'bool'
  if (meta?.type === 'int' || meta?.type === 'float') return 'compteur'
  if (typeof value === 'number') return 'compteur'
  if (typeof value === 'string') return 'texte'
  return 'bool'
}

/** Bornes d'un compteur d'après le catalogue ; absentes si le catalogue n'en donne pas. */
export function counterBounds(meta: Pick<FlagDefinition, 'minValue' | 'maxValue'> | undefined): {
  min?: number
  max?: number
} {
  const toNumber = (raw: unknown) => {
    if (raw === undefined || raw === null || raw === '') return undefined
    const n = typeof raw === 'number' ? raw : Number(raw)
    return Number.isFinite(n) ? n : undefined
  }
  return { min: toNumber(meta?.minValue), max: toNumber(meta?.maxValue) }
}
