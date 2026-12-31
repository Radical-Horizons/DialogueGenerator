/**
 * Catégorie et contexte GDD d'un template, pour la recherche et le détail du catalogue.
 */
import type { Template } from '../types/template'

/** Aligné sur le défaut backend (`category` vide → « Général »). */
export const TEMPLATE_UNCATEGORIZED_LABEL = 'Général'

export function templateCategoryKey(template: Template): string {
  return template.category?.trim() || TEMPLATE_UNCATEGORIZED_LABEL
}

function collectContextValue(value: unknown, into: string[]): void {
  if (typeof value === 'string') {
    if (value.trim()) {
      into.push(value)
    }
    return
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectContextValue(item, into)
    }
    return
  }
  if (value && typeof value === 'object') {
    for (const nested of Object.values(value as Record<string, unknown>)) {
      collectContextValue(nested, into)
    }
  }
}

/** Lieux d'un template, du plus large au plus précis, chacun une fois. */
export function templatePlaces({ configuration: cfg }: Template): string[] {
  return distinct([
    cfg.region,
    cfg.selectedRegion,
    ...cfg.locations,
    cfg.subLocation,
    ...(cfg.selectedSubLocations ?? []),
  ])
}

function distinct(names: (string | null | undefined)[]): string[] {
  return [...new Set(names.map((name) => name?.trim() ?? '').filter(Boolean))]
}

const LINKED_ENTRY_KEYS = [
  'characters_full',
  'characters_excerpt',
  'locations_full',
  'locations_excerpt',
  'items_full',
  'items_excerpt',
  'species_full',
  'species_excerpt',
  'communities_full',
  'communities_excerpt',
] as const

/** Fiches liées au template, hors personnages et lieux déjà nommés. */
export function templateLinkedEntries(template: Template): string[] {
  const { characters, contextSelections } = template.configuration
  const named = new Set([...distinct(characters), ...templatePlaces(template)])
  return distinct(LINKED_ENTRY_KEYS.flatMap((key) => contextSelections?.[key] ?? [])).filter(
    (name) => !named.has(name),
  )
}

export function snapshotContextTokens(template: Template): string[] {
  const cfg = template.configuration
  const tokens = [...distinct(cfg.characters), ...templatePlaces(template)]

  const selections = cfg.contextSelections
  if (selections && typeof selections === 'object') {
    for (const value of Object.values(selections)) {
      collectContextValue(value, tokens)
    }
  }
  return tokens
}
