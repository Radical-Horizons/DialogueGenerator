/**
 * Story 20.19 (R21) : résolution des saisies de trait, caractéristique, compétence et flag
 * contre les catalogues Unity.
 */
import { describe, expect, it } from 'vitest'
import type { TraitCatalogEntry } from '../types/traitCatalog'
import {
  catalogPresentUnknownMessage,
  catalogRefusalMessage,
  isKnownCatalogId,
  isKnownFlag,
  isKnownTrait,
  outOfCatalogTitle,
  resolveCatalogId,
  resolveFlag,
  resolveTrait,
  traitDatalistOptions,
} from './mechanicsCatalog'

const trait = (label: string, aliases: string[] = []): TraitCatalogEntry => ({
  label,
  aliases,
  axis: '',
  sphere: 'Caractère',
  pole: 'positive',
})

const traits = [
  trait('Empathique'),
  trait('Loyale', ['Loyal']),
  trait('Courageuse', ['Courageux']),
  trait('Provocatrice', ['Provocateur']),
  trait('Discrète', ['Discret']),
  trait('Indiscrète', ['Indiscret']),
]

const skills = [
  { id: 'Rhétorique', label: 'Rhétorique' },
  { id: 'ArmesdePoing', label: 'Armes de Poing' },
  { id: 'Artisanat', label: 'Artisanat' },
]

describe('resolveTrait', () => {
  it('R21-a : casse et accents ignorés, écrit sous le libellé du catalogue', () => {
    expect(resolveTrait('empathique', traits)).toEqual({ known: true, value: 'Empathique' })
    expect(resolveTrait('  DISCRETE ', traits)).toEqual({ known: true, value: 'Discrète' })
  })

  it('R21-b : un alias de genre s’écrit sous le libellé du catalogue', () => {
    expect(resolveTrait('Loyal', traits)).toEqual({ known: true, value: 'Loyale' })
    expect(resolveTrait('Courageux', traits)).toEqual({ known: true, value: 'Courageuse' })
    expect(resolveTrait('provocateur', traits)).toEqual({ known: true, value: 'Provocatrice' })
  })

  it('R21-c : faute de frappe refusée, suggestion la plus proche', () => {
    expect(resolveTrait('Empatique', traits)).toEqual({ known: false, suggestion: 'Empathique', prefix: false })
  })

  it('début de mot : inconnu mais encore préfixe, suggestion par le début', () => {
    expect(resolveTrait('Empa', traits)).toEqual({ known: false, suggestion: 'Empathique', prefix: true })
    // « Discret » est l'alias : connu, alors qu'il commence aussi « Discrète ».
    expect(resolveTrait('Discret', traits)).toEqual({ known: true, value: 'Discrète' })
  })

  it('rien d’approchant : pas de suggestion', () => {
    expect(resolveTrait('Xylophone', traits)).toEqual({ known: false, suggestion: null, prefix: false })
  })
})

describe('resolveCatalogId', () => {
  it('libellé ou id, écrit sous l’id Unity', () => {
    expect(resolveCatalogId('Armes de Poing', skills)).toEqual({ known: true, value: 'ArmesdePoing' })
    expect(resolveCatalogId('rhetorique', skills)).toEqual({ known: true, value: 'Rhétorique' })
  })

  it('R21-d : « Rhetorik » refusé, « Rhétorique » suggéré', () => {
    expect(resolveCatalogId('Rhetorik', skills)).toEqual({ known: false, suggestion: 'Rhétorique', prefix: false })
  })
})

describe('resolveFlag', () => {
  it('R21-e : catalogue ou flags du dialogue acceptés, sous leur id', () => {
    expect(resolveFlag('CADRAN_EMPORTE', ['CADRAN_EMPORTE'], [])).toEqual({ known: true, value: 'CADRAN_EMPORTE' })
    expect(resolveFlag('met_grish', ['CADRAN_EMPORTE'], ['MET_GRISH'])).toEqual({ known: true, value: 'MET_GRISH' })
  })

  it('R21-e : autre flag refusé, suggestion la plus proche', () => {
    expect(resolveFlag('CADRAN_EMPORT', ['CADRAN_EMPORTE', 'PLAYER_INFLUENCE'], [])).toEqual({
      known: false,
      suggestion: 'CADRAN_EMPORTE',
      prefix: true,
    })
    expect(resolveFlag('MET_GRSH', [], ['MET_GRISH'])).toMatchObject({ known: false, suggestion: 'MET_GRISH' })
  })
})

describe('messages', () => {
  it('un message de refus par type, celui du board pour un trait', () => {
    expect(catalogRefusalMessage('trait', 'Empatique')).toBe("« Empatique » n'est pas au catalogue des traits : saisie refusée.")
    expect(catalogRefusalMessage('skill', 'Rhetorik')).toBe("« Rhetorik » n'est pas au catalogue des compétences : saisie refusée.")
    expect(catalogRefusalMessage('attribute', 'Raisonn')).toMatch(/catalogue des caractéristiques : saisie refusée/)
    expect(catalogRefusalMessage('flag', 'X')).toBe(
      "« X » n'est ni au catalogue des flags ni dans les flags du dialogue : saisie refusée.",
    )
    expect(catalogPresentUnknownMessage('trait', 'Empatique')).toBe("« Empatique » n'est pas au catalogue des traits ; gardé tel quel.")
    expect(outOfCatalogTitle('trait')).toBe('hors catalogue des traits')
  })

  it('autocomplétion : libellés puis alias, l’alias nommant son libellé', () => {
    expect(traitDatalistOptions([trait('Loyale', ['Loyal'])])).toEqual([{ value: 'Loyale' }, { value: 'Loyal', label: 'Loyale' }])
  })
})

describe('isKnownTrait / isKnownCatalogId', () => {
  it('connu ou non, sans suggestion', () => {
    expect(isKnownTrait('loyal', traits)).toBe(true)
    expect(isKnownTrait('Empatique', traits)).toBe(false)
    expect(isKnownCatalogId('armes de poing', skills)).toBe(true)
    expect(isKnownCatalogId('Rhetorik', skills)).toBe(false)
    expect(isKnownFlag('cadran_emporte', ['CADRAN_EMPORTE'], [])).toBe(true)
    expect(isKnownFlag('MET_GRISH', ['CADRAN_EMPORTE'], ['MET_GRISH'])).toBe(true)
    expect(isKnownFlag('MET_GRIS', ['CADRAN_EMPORTE'], ['MET_GRISH'])).toBe(false)
  })
})
