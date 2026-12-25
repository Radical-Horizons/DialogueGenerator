/** Références GDD d'un template : alias et noms approchés remis au nom canonique. */
import type { ContextSelection } from '../types/api'
import type { TemplateConfiguration } from '../types/template'

function remapNames(values: string[], resolvedRefs: Record<string, string>): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const value of values) {
    const canonical = resolvedRefs[value] ?? value
    if (!seen.has(canonical)) {
      seen.add(canonical)
      out.push(canonical)
    }
  }
  return out
}

function remapContextSelections(
  selections: ContextSelection,
  resolvedRefs: Record<string, string>,
): ContextSelection {
  const keys = [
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
  const next = { ...selections }
  for (const key of keys) {
    const raw = next[key]
    if (Array.isArray(raw)) {
      next[key] = remapNames(raw, resolvedRefs)
    }
  }
  return next
}

/** `resolvedRefs` : ancien libellé → nom canonique. Un nom inconnu du GDD reste tel quel. */
export function resolveTemplateReferences(
  configuration: TemplateConfiguration,
  resolvedRefs: Record<string, string>,
): TemplateConfiguration {
  const config = { ...configuration }
  config.characters = remapNames(config.characters ?? [], resolvedRefs)
  config.locations = remapNames(config.locations ?? [], resolvedRefs)
  if (config.region && resolvedRefs[config.region]) {
    config.region = resolvedRefs[config.region]
  }
  if (config.subLocation && resolvedRefs[config.subLocation]) {
    config.subLocation = resolvedRefs[config.subLocation]
  }
  if (config.selectedRegion && resolvedRefs[config.selectedRegion]) {
    config.selectedRegion = resolvedRefs[config.selectedRegion]
  }
  if (config.selectedSubLocations) {
    config.selectedSubLocations = remapNames(config.selectedSubLocations, resolvedRefs)
  }
  if (config.contextSelections) {
    config.contextSelections = remapContextSelections(config.contextSelections, resolvedRefs)
  }
  return config
}
