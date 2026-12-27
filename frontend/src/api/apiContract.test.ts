/**
 * `generated/contract.ts` compare chaque type exporté qui porte le nom d'un schéma de l'API à ce
 * schéma ; `tsc` fait la comparaison, ce test garantit qu'aucun type n'y manque.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { exportedTypes } from '../../scripts/exported-types.mjs'

const src = path.resolve(__dirname, '..')
const generated = (name: string) => readFileSync(path.join(src, 'api', 'generated', name), 'utf8')

describe('contrat API ↔ interface', () => {
  it('couvre chaque type exporté du nom d’un schéma', () => {
    const schemas = new Set(
      [...generated('schema.ts').matchAll(/^ {8}"?(\w+?)(?:-(?:Input|Output))?"?: /gm)].map((match) => match[1]),
    )
    const contract = generated('contract.ts')
    const imports = new Map(
      [...contract.matchAll(/^import type \* as (M\d+) from '(.+)'$/gm)].map((match) => [match[2], match[1]]),
    )
    const missing = exportedTypes(src)
      .filter(([name]) => schemas.has(name))
      .filter(([name, module]) => !contract.includes(`<${imports.get(module)}.${name}, `))
    expect(missing, 'lancer `npm run api:contract` à la racine').toEqual([])
    expect(schemas.size).toBeGreaterThan(100)
  })
})
