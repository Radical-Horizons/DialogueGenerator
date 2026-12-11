/**
 * Tests persistance du tri bibliothèque (Story 8.4 / FR83).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  DEFAULT_DIALOGUE_LIST_SORT,
  DIALOGUE_LIST_SORT_STORAGE_KEY,
  compareDialogueListEntries,
  isDialogueListSortType,
  loadDialogueListSort,
  saveDialogueListSort,
} from './dialogueListSort'

describe('dialogueListSort', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    localStorage.clear()
  })

  it('valide uniquement les tris connus', () => {
    expect(isDialogueListSortType('size-desc')).toBe(true)
    expect(isDialogueListSortType('date-desc')).toBe(true)
    expect(isDialogueListSortType('nope')).toBe(false)
    expect(isDialogueListSortType(null)).toBe(false)
  })

  it('charge date-desc par défaut si absent ou invalide', () => {
    expect(loadDialogueListSort()).toBe(DEFAULT_DIALOGUE_LIST_SORT)
    localStorage.setItem(DIALOGUE_LIST_SORT_STORAGE_KEY, 'garbage')
    expect(loadDialogueListSort()).toBe(DEFAULT_DIALOGUE_LIST_SORT)
  })

  it('persiste et recharge un tri valide', () => {
    saveDialogueListSort('size-asc')
    expect(localStorage.getItem(DIALOGUE_LIST_SORT_STORAGE_KEY)).toBe('size-asc')
    expect(loadDialogueListSort()).toBe('size-asc')
  })
})

describe('dialogueListSort — clé de stockage et comparateur partagés (20.26 lot B)', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('une clé propre à chaque liste', () => {
    saveDialogueListSort('name-desc', 'autre.cle')
    expect(localStorage.getItem('autre.cle')).toBe('name-desc')
    expect(localStorage.getItem(DIALOGUE_LIST_SORT_STORAGE_KEY)).toBeNull()
    expect(loadDialogueListSort('autre.cle')).toBe('name-desc')
    expect(loadDialogueListSort()).toBe(DEFAULT_DIALOGUE_LIST_SORT)
  })

  it('stockage refusé : défaut, rien ne casse', () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceeded')
    })
    expect(loadDialogueListSort('autre.cle')).toBe(DEFAULT_DIALOGUE_LIST_SORT)
    expect(() => saveDialogueListSort('size-asc', 'autre.cle')).not.toThrow()
    getItem.mockRestore()
    setItem.mockRestore()
  })

  const entry = (filename: string, modified_time: string, title?: string, node_count?: number) => ({
    filename,
    modified_time,
    title,
    node_count,
  })
  const LIST = [
    entry('b.json', '2026-12-02T09:00:00', 'Éclat', 4),
    entry('a.json', '2026-12-03T09:00:00', undefined, undefined),
    entry('c.json', '2026-12-01T09:00:00', 'zèle', 9),
  ]
  const order = (sort: Parameters<typeof compareDialogueListEntries>[0]) =>
    [...LIST].sort(compareDialogueListEntries(sort)).map((e) => e.filename)

  it.each([
    ['date-desc', ['a.json', 'b.json', 'c.json']],
    ['date-asc', ['c.json', 'b.json', 'a.json']],
    ['name-asc', ['a.json', 'b.json', 'c.json']],
    ['name-desc', ['c.json', 'b.json', 'a.json']],
    ['size-desc', ['c.json', 'b.json', 'a.json']],
    ['size-asc', ['b.json', 'c.json', 'a.json']],
  ] as const)('%s', (sort, expected) => {
    expect(order(sort)).toEqual(expected)
  })

  it('dates égales ou illisibles : départage par titre affiché, jamais NaN', () => {
    const tied = [
      entry('z.json', 'pas une date', 'Zèle'),
      entry('y.json', '2026-12-01T09:00:00', 'Brume'),
      entry('x.json', '2026-12-01T09:00:00', 'Aube'),
    ]
    for (const sort of ['date-desc', 'date-asc'] as const) {
      const compare = compareDialogueListEntries(sort)
      expect(Number.isNaN(compare(tied[0], tied[1]))).toBe(false)
      expect(compare(tied[1], tied[2])).toBeGreaterThan(0)
    }
    expect([...tied].sort(compareDialogueListEntries('date-desc')).map((e) => e.title)).toEqual(['Aube', 'Brume', 'Zèle'])
  })

  it('titres : le titre affiché (nom de fichier mis en forme sans titre)', () => {
    const compare = compareDialogueListEntries('name-asc')
    expect(compare(entry('mon_dialogue.json', '2026-12-01T09:00:00'), entry('b.json', '2026-12-01T09:00:00', 'Lune'))).toBeGreaterThan(0)
  })

  it('taille : accesseur optionnel (`node_count` par défaut)', () => {
    const list = [
      { ...entry('a.json', '2026-12-01T09:00:00', 'A', 9), reply_count: 1 },
      { ...entry('b.json', '2026-12-01T09:00:00', 'B', 2), reply_count: 7 },
    ]
    expect([...list].sort(compareDialogueListEntries('size-desc')).map((e) => e.filename)).toEqual(['a.json', 'b.json'])
    expect(
      [...list].sort(compareDialogueListEntries('size-desc', (d) => d.reply_count ?? d.node_count)).map((e) => e.filename),
    ).toEqual(['b.json', 'a.json'])
  })
})
