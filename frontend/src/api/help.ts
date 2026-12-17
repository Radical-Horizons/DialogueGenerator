/**
 * Guides d'auteur (story 20.22) : `GET /api/v1/help/guides/{id}`. Seuls les guides de la liste
 * blanche `docs/guides/auteur/` sont servis ; tout autre identifiant répond 404. Lecture ouverte
 * à tous, invité compris.
 */
import apiClient from './client'

export interface HelpGuideSection {
  /** Ancre de la section (`/aide?guide=…#ancre`). */
  id: string
  title: string
  /** Markdown simple : paragraphes et listes. */
  text: string
}

export interface HelpGuide {
  id: string
  title: string
  sections: HelpGuideSection[]
}

export interface HelpGuideSummary {
  id: string
  title: string
  sections: { id: string; title: string }[]
}

export async function getHelpGuide(guideId: string): Promise<HelpGuide> {
  const response = await apiClient.get<HelpGuide>(`/api/v1/help/guides/${encodeURIComponent(guideId)}`)
  return response.data
}

export async function listHelpGuides(): Promise<HelpGuideSummary[]> {
  const response = await apiClient.get<{ guides: HelpGuideSummary[] }>('/api/v1/help/guides')
  return response.data.guides
}
