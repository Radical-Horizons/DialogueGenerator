/**
 * Guides d'auteur (stories 20.22 et 11.2) : `GET /api/v1/help/guides`, sections comprises, dans
 * l'ordre de lecture. Seuls les guides de la liste blanche `docs/guides/auteur/` sont servis.
 * Lecture ouverte à tous, invité compris.
 */
import apiClient from './client'

export interface HelpGuideSection {
  /** Ancre de la section (`/aide?guide=…#ancre`). */
  id: string
  title: string
  /** Markdown simple, découpé par `parseHelpText`. */
  text: string
}

export interface HelpGuide {
  id: string
  title: string
  sections: HelpGuideSection[]
}

export async function listHelpGuides(): Promise<HelpGuide[]> {
  const response = await apiClient.get<{ guides: HelpGuide[] }>('/api/v1/help/guides')
  return response.data.guides
}
