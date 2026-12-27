import { describe, expect, it } from 'vitest'
import { suggestMentions } from './briefMentions'

const entry = (name: string, pageId?: string) => ({
  name,
  data: pageId ? { notion_page_id: pageId } : {},
})
const none = { characters: [], locations: [], items: [], species: [], communities: [] }

describe('suggestMentions', () => {
  it('propose d’abord les noms qui commencent par la saisie, sans casse ni accents', () => {
    const catalogs = {
      ...none,
      characters: [entry('Vieille Uresaïr'), entry('Uresaïr', 'page-1')],
      locations: [entry('Uresaïr-les-Bains')],
    }

    expect(suggestMentions('uresair', catalogs)).toEqual([
      { category: 'characters', name: 'Uresaïr', entryId: 'page-1' },
      { category: 'locations', name: 'Uresaïr-les-Bains', entryId: null },
      { category: 'characters', name: 'Vieille Uresaïr', entryId: null },
    ])
  })

  it('ne propose rien sans saisie, et huit fiches au plus', () => {
    const catalogs = { ...none, items: Array.from({ length: 12 }, (_, i) => entry(`Lame ${i}`)) }

    expect(suggestMentions('', catalogs)).toEqual([])
    expect(suggestMentions('lame', catalogs)).toHaveLength(8)
  })
})
