import { describe, expect, it } from 'vitest'
import type { GddTraitAxis } from '../types/gddFiches'
import { traitKey, traitValueFromAxes } from './traitAxes'

const axis = (positive: string, negative: string, value: number): GddTraitAxis => ({
  axis: `${positive} ↔ ${negative}`,
  positive,
  negative,
  value,
})

const AXES = [
  axis('Empathique', 'Insensible', 20),
  axis('Humble', 'Orgueilleuse', -40),
  axis('Loyale', 'Traîtresse', 15),
  axis('Posée', 'Instable', -20),
]

describe('traitValueFromAxes (story 20.24 lot B)', () => {
  it('un trait vaut la valeur de l’axe vue depuis son pôle', () => {
    expect(traitValueFromAxes('Empathique', AXES)).toBe(20)
    expect(traitValueFromAxes('Insensible', AXES)).toBe(-20)
    expect(traitValueFromAxes('Orgueilleuse', AXES)).toBe(40)
  })

  it('sans casse, sans accents, au masculin comme au féminin', () => {
    expect(traitValueFromAxes('empathique', AXES)).toBe(20)
    expect(traitValueFromAxes('Loyal', AXES)).toBe(15)
    expect(traitValueFromAxes('Orgueilleux', AXES)).toBe(40)
    expect(traitValueFromAxes('Traître', AXES)).toBe(-15)
    expect(traitValueFromAxes('Pose', AXES)).toBe(-20)
    expect(traitValueFromAxes('Posé', AXES)).toBe(-20)
  })

  it('trait sans axe, PJ sans axe : 0', () => {
    expect(traitValueFromAxes('Courageux', AXES)).toBe(0)
    expect(traitValueFromAxes('Empathique', [])).toBe(0)
    expect(traitValueFromAxes('', AXES)).toBe(0)
  })

  it('formes comparables', () => {
    expect(traitKey('Ingénieuse')).toBe(traitKey('Ingénieux'))
    expect(traitKey('Active')).toBe(traitKey('Actif'))
    expect(traitKey('Discrète')).toBe(traitKey('Discret'))
    expect(traitKey('Humble')).not.toBe(traitKey('Insensible'))
  })
})
