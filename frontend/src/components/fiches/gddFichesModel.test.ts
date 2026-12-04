import { describe, expect, it } from 'vitest'
import type { GddFicheSummary } from '../../types/gddFiches'
import {
  ficheMatches,
  formatNotionDate,
  notionStateLabel,
  notionStateTone,
  parseSectionText,
  sceneCountLabel,
  normalizeNotionId,
  splitDigits,
} from './gddFichesModel'

describe('gddFichesModel', () => {
  it('liste de répliques « … » → citations ; le reste en paragraphes sans marques markdown', () => {
    expect(parseSectionText('- « Un. »\n\t- « Deux. »')).toEqual({ kind: 'quotes', quotes: ['Un.', 'Deux.'] })
    expect(parseSectionText('### Titre\n\tTexte **gras**')).toEqual({ kind: 'text', paragraphs: ['Titre', 'Texte gras'] })
  })

  it('état Notion : « A relire » → « À RELIRE », tons', () => {
    expect(notionStateLabel('A relire')).toBe('À RELIRE')
    expect(notionStateLabel('')).toBe('—')
    expect(notionStateTone('Implémenté')).toBe('ok')
    expect(notionStateTone('Eléments liés à gérer')).toBe('pending')
    expect(notionStateTone('A relire')).toBe('neutral')
  })

  it('dates, compteurs et chiffres en mono', () => {
    expect(formatNotionDate('2026-07-22T12:00:00.000Z')).toBe('22/07/2026')
    expect(formatNotionDate(null)).toBeNull()
    expect(sceneCountLabel(1)).toBe('1 SCÈNE')
    expect(sceneCountLabel(4)).toBe('4 SCÈNES')
    expect(splitDigits('47 Nuées')).toEqual([{ text: '47', mono: true }, { text: ' Nuées', mono: false }])
  })

  it('date Notion : date seule rendue telle quelle, instant rendu en heure locale', () => {
    expect(formatNotionDate('2026-07-22')).toBe('22/07/2026')
    const local = new Date(2026, 0, 31, 23, 30)
    expect(formatNotionDate(local.toISOString())).toBe('31/01/2026')
  })

  it('filtre : le type seul suffit, sans accents ni casse', () => {
    const fiche: GddFicheSummary = {
      id: 'x', name: 'Borialis', type: 'Rêveur éveillé', epithet: '', occupation: '',
      notion_state: '', notion_modified_at: null, synced_at: null, uses: [],
    }
    expect(ficheMatches(fiche, 'REVEUR EVEILLE')).toBe(true)
    expect(ficheMatches(fiche, 'dormeur')).toBe(false)
  })

  it('id Notion comparable sans tirets ni casse', () => {
    expect(normalizeNotionId('ABC-12-de')).toBe(normalizeNotionId('abc12DE'))
  })
})
