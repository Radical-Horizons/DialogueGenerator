/**
 * Teinte de lieu d'une scène (story 20.20 lot A, R22-A1 à A3).
 */
import { describe, expect, it } from 'vitest'
import { nightTokens, paperTokens } from '../theme/tokenValues'
import {
  TINT_KEYS,
  ambianceStatusLabel,
  ambianceWashes,
  chosenPlaceTint,
  defaultPlaceTint,
  keepsPlaceTint,
  placeTint,
  tintAccent,
  withPlaceTint,
} from './sceneAmbiance'
import type { SceneSheet } from './sceneSheet'

const sheet = (place: SceneSheet['place']): SceneSheet => ({ npcs: [], pc: null, place, brief: '', linkedEntries: [] })

describe('placeTint', () => {
  it('R22-A1 : sans teinte choisie, une teinte stable tirée du nom, la même d’une scène à l’autre', () => {
    const tint = placeTint({ name: 'Caravane-atelier' })
    expect(TINT_KEYS).toContain(tint)
    expect(placeTint({ name: 'Caravane-atelier', entryId: 'x' } as never)).toBe(tint)
    // Casse, accents, apostrophes et espaces ne changent pas le lieu.
    expect(placeTint({ name: '  caravane-ATELIER ' })).toBe(tint)
    expect(defaultPlaceTint('L’Atelier du cartographe')).toBe(defaultPlaceTint("l'atelier du Cartographe"))
  })

  it('le défaut se répartit sur les huit teintes', () => {
    const names = Array.from({ length: 200 }, (_, i) => `Lieu numéro ${i}`)
    const used = new Set(names.map((name) => defaultPlaceTint(name)))
    expect(used.size).toBe(TINT_KEYS.length)
  })

  it('R22-A2 : la teinte choisie l’emporte ; une valeur inconnue retombe sur celle du nom', () => {
    expect(placeTint({ name: 'Caravane-atelier', tint: 'ardoise' })).toBe('ardoise')
    expect(chosenPlaceTint({ name: 'Caravane-atelier', tint: 'ardoise' })).toBe('ardoise')
    expect(placeTint({ name: 'Caravane-atelier', tint: 'turquoise' })).toBe(defaultPlaceTint('Caravane-atelier'))
    expect(chosenPlaceTint({ name: 'Caravane-atelier', tint: 'turquoise' })).toBeNull()
  })

  it('R22-A3 : sans lieu (ou nom vide), aucune teinte, même choisie', () => {
    expect(placeTint(null)).toBeNull()
    expect(placeTint(undefined)).toBeNull()
    expect(placeTint({ name: '   ', tint: 'braise' })).toBeNull()
    expect(chosenPlaceTint({ name: '', tint: 'braise' })).toBeNull()
  })
})

describe('withPlaceTint', () => {
  it('écrit la teinte sur le lieu en gardant ses autres champs', () => {
    const next = withPlaceTint(sheet({ name: 'La Forge', entryId: 'page-forge' }), 'mousse')
    expect(next.place).toEqual({ name: 'La Forge', entryId: 'page-forge', tint: 'mousse' })
  })

  it('sans lieu, la fiche ne change pas', () => {
    const base = sheet(null)
    expect(withPlaceTint(base, 'mousse')).toBe(base)
  })
})

describe('ambianceWashes', () => {
  it('Nuit : lavis du board, triplet lu dans les tokens', () => {
    const washes = ambianceWashes('braise', 'nuit')
    expect(washes.hero).toBe(
      'linear-gradient(90deg, rgba(var(--dg-ambiance-braise-wash), 0.05) 0%, rgba(var(--dg-ambiance-braise-wash), 0.16) 100%)',
    )
    expect(washes.main).toBe(
      'radial-gradient(90% 70% at 20% 0%, rgba(var(--dg-ambiance-braise-wash), 0.09) 0%, rgba(var(--dg-ambiance-braise-wash), 0.03) 55%, rgba(var(--dg-ambiance-braise-wash), 0) 85%)',
    )
    expect(washes.ring).toBe('rgba(var(--dg-ambiance-braise-wash), 0.6)')
  })

  it('Papier : opacités × 0,75, anneau à 0,55', () => {
    const washes = ambianceWashes('ardoise', 'papier')
    expect(washes.hero).toContain('rgba(var(--dg-ambiance-ardoise-wash), 0.0375) 0%')
    expect(washes.hero).toContain('rgba(var(--dg-ambiance-ardoise-wash), 0.12) 100%')
    expect(washes.main).toContain('0.0675) 0%')
    expect(washes.ring).toBe('rgba(var(--dg-ambiance-ardoise-wash), 0.55)')
  })

  it('chaque teinte a son accent et son lavis dans les deux thèmes', () => {
    for (const tint of TINT_KEYS) {
      expect(tintAccent(tint)).toBe(`var(--dg-ambiance-${tint}-accent)`)
      for (const tokens of [nightTokens, paperTokens]) {
        expect(tokens.ambiance[`${tint}Accent`]).toMatch(/^#[0-9a-f]{6}$/)
        expect(tokens.ambiance[`${tint}Wash`]).toMatch(/^\d{1,3}, \d{1,3}, \d{1,3}$/)
      }
    }
  })
})

describe('ambianceStatusLabel', () => {
  it('« AMBIANCE PLEINE · BRAISE », sans teinte sans lieu, rien en Aucune (barre du board `Main`)', () => {
    expect(ambianceStatusLabel('pleine', 'braise')).toBe('AMBIANCE PLEINE · BRAISE')
    expect(ambianceStatusLabel('reduite', 'cendre')).toBe('AMBIANCE RÉDUITE · CENDRE')
    expect(ambianceStatusLabel('pleine', null)).toBe('AMBIANCE PLEINE')
    expect(ambianceStatusLabel('aucune', 'braise')).toBeNull()
  })
})

describe('keepsPlaceTint — la teinte suit la frappe, pas un autre lieu', () => {
  it('écrire ou effacer en fin de nom garde la teinte, casse et accents ignorés', () => {
    expect(keepsPlaceTint('La Forge', 'La Forge basse')).toBe(true)
    expect(keepsPlaceTint('La Forge basse', 'La Forg')).toBe(true)
    expect(keepsPlaceTint('la forge', 'LA FÔRGE')).toBe(true)
  })

  it('un autre lieu la perd', () => {
    expect(keepsPlaceTint('La Forge', 'Sous un pont')).toBe(false)
    expect(keepsPlaceTint('La Forge', 'La Fonderie')).toBe(false)
  })
})
