import { describe, expect, it } from 'vitest'
import { resolveGddCanonicalName } from './gddEntityNames'

describe('gddEntityNames', () => {
  const catalog = [
    {
      name: 'Uresaïr',
      data: {
        Nom: 'Uresaïr',
        values: { Alias: 'Seigneuresse' },
      },
    },
  ]

  it('résout Seigneuresse Uresaïr vers Uresaïr', () => {
    expect(resolveGddCanonicalName('Seigneuresse Uresaïr', catalog)).toBe('Uresaïr')
  })

  it('résout « Nom, alias » (Akthar-Neth Amatru, l’Exégète) vers le Nom canonique', () => {
    const aktharCatalog = [
      {
        name: 'Akthar-Neth Amatru',
        data: {
          Nom: 'Akthar-Neth Amatru',
          values: { Alias: 'Grand-Père, l\u2019Exégète' },
        },
      },
    ]
    expect(
      resolveGddCanonicalName("Akthar-Neth Amatru, l'Exégète", aktharCatalog),
    ).toBe('Akthar-Neth Amatru')
    expect(
      resolveGddCanonicalName('Akthar-Neth Amatru, l\u2019Exégète', aktharCatalog),
    ).toBe('Akthar-Neth Amatru')
  })
})
