import { describe, expect, it } from 'vitest'
import type { FieldInfo } from '../types/contextFields'
import { essentialPathsOf, sentFieldConfigs, withEssentials } from './contextFields'

const field = (flags: Partial<FieldInfo>): FieldInfo => ({
  path: 'p',
  label: 'p',
  type: 'string',
  depth: 0,
  frequency: 1,
  suggested: false,
  ...flags,
})

describe('essentialPathsOf', () => {
  const fields = {
    Nom: field({ is_essential: true, is_metadata: 'true' }),
    Résumé: field({ is_essential: 'true', is_metadata: false }),
    Voix: field({ is_essential: false }),
    Désir: field({ is_essential: true }),
  }

  it('sépare métadonnées et contexte, drapeau en booléen ou en chaîne', () => {
    expect(essentialPathsOf(fields, true)).toEqual(['Nom'])
    expect(essentialPathsOf(fields, false)).toEqual(['Résumé', 'Désir'])
  })
})

describe('champs envoyés', () => {
  it('essentiels d’abord, sans doublon', () => {
    expect(withEssentials(['Nom'], ['Voix', 'Nom'])).toEqual(['Nom', 'Voix'])
    expect(withEssentials(undefined, ['Voix'])).toEqual(['Voix'])
  })

  it('les seuls types que l’auteur a réduits, essentiels compris', () => {
    expect(
      sentFieldConfigs({
        fieldConfigs: { character: ['Voix'], item: ['Usage'] },
        essentialFields: { character: ['Nom'], species: ['Nom'] },
        narrowedFields: { character: true, item: false },
      }),
    ).toEqual({ character: ['Nom', 'Voix'] })
  })

  it('rien de réduit : aucun champ envoyé, les fiches partent entières', () => {
    expect(
      sentFieldConfigs({ fieldConfigs: { character: ['Voix'] }, essentialFields: {}, narrowedFields: {} }),
    ).toBeUndefined()
  })
})
