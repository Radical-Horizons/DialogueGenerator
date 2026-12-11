/**
 * Client des fiches GDD : axes de caractère d'un PJ (story 20.24 lot B).
 */
import { describe, expect, it, vi } from 'vitest'

const getMock = vi.fn()

vi.mock('./client', () => ({
  default: {
    get: (...args: unknown[]) => getMock(...args),
  },
}))

describe('getTraitAxes', () => {
  it("encode l'id dans le chemin et renvoie le corps", async () => {
    getMock.mockResolvedValue({ data: { entryId: 'a b', axes: [] } })
    const { getTraitAxes } = await import('./gddFiches')
    await expect(getTraitAxes('a b')).resolves.toEqual({ entryId: 'a b', axes: [] })
    expect(getMock).toHaveBeenCalledWith('/api/v1/gdd-fiches/trait-axes/a%20b')
  })
})
