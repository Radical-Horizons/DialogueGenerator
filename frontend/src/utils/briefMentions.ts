/** Fiches du GDD proposées à la frappe d'une mention dans le brief. */
import type { GddCatalogEntry } from './gddEntityNames'
import { CATEGORIES_WITH_MODE, type MentionCategory } from './sceneSheet'
import { speakerKey } from './sceneDramatis'

const SUGGESTION_LIMIT = 8

export interface MentionSuggestion {
  category: MentionCategory
  name: string
  entryId: string | null
}

/** Noms qui contiennent la saisie, sans casse ni accents ; ceux qui commencent par elle d'abord. */
export function suggestMentions(
  typed: string,
  catalogs: Record<MentionCategory, readonly GddCatalogEntry[]>,
): MentionSuggestion[] {
  const wanted = speakerKey(typed)
  if (!wanted) return []
  const found: Array<{ suggestion: MentionSuggestion; startsWith: boolean }> = []
  for (const category of CATEGORIES_WITH_MODE) {
    for (const entry of catalogs[category]) {
      const at = speakerKey(entry.name).indexOf(wanted)
      if (at < 0) continue
      const pageId = entry.data?.notion_page_id
      found.push({
        suggestion: {
          category,
          name: entry.name,
          entryId: typeof pageId === 'string' ? pageId : null,
        },
        startsWith: at === 0,
      })
    }
  }
  return found
    .sort((a, b) => Number(b.startsWith) - Number(a.startsWith))
    .slice(0, SUGGESTION_LIMIT)
    .map(({ suggestion }) => suggestion)
}
