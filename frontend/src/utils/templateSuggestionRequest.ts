/**
 * Scénario envoyé aux Suggestions de templates (Story 6.9) : la fiche de la scène ouverte, ou de
 * la dernière quittée. Le classement est fait par le serveur.
 */
import type { TemplateSuggestionRequest } from '../types/template'
import type { GddCatalogEntry } from './gddEntityNames'
import type { SceneSheet } from './sceneSheet'

function rencontreInitialeOf(character: GddCatalogEntry): string {
  const sections = character.data?.sections
  if (!sections || typeof sections !== 'object') return ''
  return String((sections as Record<string, unknown>).rencontre_initiale ?? '').trim()
}

export function sceneSuggestionRequest(
  sheet: SceneSheet,
  catalog: GddCatalogEntry[],
): TemplateSuggestionRequest {
  const characters = [sheet.pc, ...sheet.npcs]
    .map((ref) => ref?.name.trim() ?? '')
    .filter(Boolean)
  const place = sheet.place?.name.trim()
  return {
    instructions: sheet.brief,
    sceneType: '',
    characters,
    locations: place ? [place] : [],
    rencontreInitialeByCharacter: Object.fromEntries(
      catalog
        .filter((character) => characters.includes(character.name))
        .map((character) => [character.name, rencontreInitialeOf(character)])
        .filter(([, text]) => text),
    ),
  }
}
