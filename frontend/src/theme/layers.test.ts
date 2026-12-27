/** Échelle des couches : l'ordre d'écriture est l'ordre d'affichage, et le CSS n'en a pas une autre. */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { layer } from './layers'

describe('couches', () => {
  it('sont rangées du fond vers l’avant, sans ex æquo', () => {
    const values = Object.values(layer)
    expect(values).toEqual([...new Set(values)].sort((a, b) => a - b))
  })

  it('gardent les croisements dont les écrans dépendent', () => {
    // Une fenêtre s'ouvre depuis un tiroir ; un toast passe devant les deux, une confirmation devant lui.
    expect(layer.drawer).toBeLessThan(layer.popover)
    expect(layer.popover).toBeLessThan(layer.modal)
    expect(layer.modal).toBeLessThan(layer.notice)
    expect(layer.notice).toBeLessThan(layer.dialog)
    // La liste d'un champ sort de toute fenêtre qui la contient.
    expect(layer.top).toBeGreaterThan(layer.toolDialog)
    // La raison d'une action inactive se lit par-dessus la liste où l'action se trouve.
    expect(Math.max(...Object.values(layer))).toBe(layer.reason)
  })

  it('ne sont pas doublées par une feuille de style', () => {
    const src = join(__dirname, '..')
    const offenders = readdirSync(src, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.css'))
      .flatMap((file) =>
        [...readFileSync(join(src, file), 'utf8').matchAll(/z-index:\s*(\d+)/g)]
          .filter((match) => Number(match[1]) >= 10)
          .map((match) => `${file} : ${match[0]}`),
      )
    expect(offenders).toEqual([])
  })
})
