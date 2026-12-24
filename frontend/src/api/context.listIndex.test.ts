/**
 * Listes du GDD en index : la scène n'a besoin que des noms, des ids et des alias.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { listCharacters, listCommunities, listItems, listLocations, listSpecies } from './context'

const getMock = vi.hoisted(() => vi.fn())

vi.mock('./client', () => ({ default: { get: getMock } }))

const LISTS = [
  ['characters', listCharacters],
  ['locations', listLocations],
  ['items', listItems],
  ['species', listSpecies],
  ['communities', listCommunities],
] as const

beforeEach(() => {
  getMock.mockReset().mockResolvedValue({ data: {} })
})

describe('listes du GDD', () => {
  it.each(LISTS)('%s : index sur demande, fiches entières par défaut', async (path, list) => {
    await list({ fields: 'index' })
    await list()

    expect(getMock.mock.calls).toEqual([
      [`/api/v1/context/${path}?fields=index`],
      [`/api/v1/context/${path}`],
    ])
  })

  it('la pagination garde son adresse', async () => {
    await listCharacters({ page: 2, page_size: 50 })

    expect(getMock).toHaveBeenCalledWith('/api/v1/context/characters?page=2&page_size=50')
  })
})
