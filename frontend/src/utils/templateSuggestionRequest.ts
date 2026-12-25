/**
 * Scénario envoyé aux Suggestions de templates (Story 6.9) : la fiche de la scène ouverte, ou de
 * la dernière quittée. Le classement est fait par le serveur, qui lit lui-même les fiches du GDD.
 */
import type { TemplateSuggestionRequest } from '../types/template'
import type { SceneSheet } from './sceneSheet'

export function sceneSuggestionRequest(sheet: SceneSheet): TemplateSuggestionRequest {
  const place = sheet.place?.name.trim()
  return {
    instructions: sheet.brief,
    sceneType: '',
    characters: [sheet.pc, ...sheet.npcs].map((ref) => ref?.name.trim() ?? '').filter(Boolean),
    locations: place ? [place] : [],
  }
}
