/**
 * Inventaire (story 15.4) : la recherche dans le GDD se joint à la requête en un seul endroit,
 * `buildSceneGeneration`. Une génération qui la poserait elle-même oublierait les fiches gardées,
 * écartées ou en COMPLET.
 */
import { expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'

/** Vitest tourne depuis `frontend/`. */
const SRC = resolve(process.cwd(), 'src')

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) {
      return name === '__tests__' || name === 'testFixtures' ? [] : sourceFiles(path)
    }
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)
      ? [relative(SRC, path).split(sep).join('/')]
      : []
  })
}

it('la recherche de la scène se joint à un seul endroit', () => {
  const writers = sourceFiles(SRC).filter(
    (file) =>
      !file.startsWith('types/') &&
      /\bgdd_search\s*(=(?!=)|:)/.test(readFileSync(join(SRC, file), 'utf-8')),
  )

  expect(writers).toEqual(['utils/sceneSheet.ts'])
})
