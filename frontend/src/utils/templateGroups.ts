/**
 * Catégorie et contexte GDD d'un template, pour les filtres du catalogue.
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

export function snapshotContextTokens(template: Template): string[] {
  const cfg = template.configuration
  const tokens: string[] = [
    ...cfg.characters,
    ...cfg.locations,
    cfg.region,
    cfg.subLocation ?? '',
    cfg.selectedRegion ?? '',
    ...(cfg.selectedSubLocations ?? []),
  ].filter((token): token is string => Boolean(token && token.trim()))

  const selections = cfg.contextSelections
  if (selections && typeof selections === 'object') {
    for (const value of Object.values(selections)) {
      collectContextValue(value, tokens)
    }
  }
  return tokens
}
