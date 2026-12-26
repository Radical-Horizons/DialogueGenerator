/** Champs de contexte d'un type de fiche : lesquels sont essentiels, lesquels partent avec une génération. */
import type { FieldInfo } from '../types/contextFields'

export function isEnabledFlag(value: boolean | string | undefined): boolean {
  return value === true || value === 'true'
}

/** Essentiels d'un onglet : métadonnées, ou contexte narratif. */
export function essentialPathsOf(fields: Record<string, FieldInfo>, metadata: boolean): string[] {
  return Object.keys(fields).filter(
    (path) => isEnabledFlag(fields[path].is_essential) && isEnabledFlag(fields[path].is_metadata) === metadata,
  )
}

/** Les essentiels d'abord, puis les autres, chacun une fois. */
export function withEssentials(essential: string[] | undefined, fields: string[]): string[] {
  return [...new Set([...(essential ?? []), ...fields])]
}

/** Champs qui partent avec une génération, par type : les choisis, et toujours les essentiels. */
export function sentFieldConfigs(
  fieldConfigs: Record<string, string[]>,
  essentialFields: Record<string, string[]>,
): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(fieldConfigs).map(([elementType, fields]) => [
      elementType,
      withEssentials(essentialFields[elementType], fields),
    ]),
  )
}
