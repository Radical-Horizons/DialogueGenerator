/**
 * Garde des couleurs en dur (story 20.16) : hors `tokenValues.ts`, une couleur `#…`, `rgb(…)` ou
 * `rgba(…)` du code resterait Nuit sous Papier. Toute couleur passe par un token (`var(--dg-…)` en
 * CSS, `redesign*` ou `theme` en TS) ; les seules exceptions sont listées ci-dessous, avec leur raison.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * `rgba(var(…), a)` n'est pas une couleur en dur : le triplet vient d'un token à thème (lavis des
 * teintes de lieu, story 20.20, `ambianceWashes`) ; seule l'opacité est écrite dans le code.
 */
const COLOR = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b|rgba?\((?!var\()[^)]*\)|hsla?\([^)]*\)/g

type Exception = { file: string; literal: string; reason: string }

/** Littéraux voulus : chacun dit pourquoi il ne suit pas le thème. */
const EXCEPTIONS: Exception[] = [
  {
    file: 'components/scene/SceneSheetBand.tsx',
    literal: '#000',
    reason: 'masque (`mask-image`) : seule l’opacité compte, pas la teinte',
  },
  {
    file: 'components/scene/script/ScriptView.tsx',
    literal: '#000',
    reason: 'masque (`mask-image`) : seule l’opacité compte, pas la teinte',
  },
  {
    file: 'components/scene/play/PlayStory.tsx',
    literal: '#000',
    reason: 'masque (`mask-image`) : seule l’opacité compte, pas la teinte',
  },
  {
    file: 'components/scene/versions/SceneVersionsDrawer.tsx',
    literal: '#000',
    reason: 'masque (`mask-image`) : seule l’opacité compte, pas la teinte',
  },
  {
    file: 'components/scene/discussion/discussionParts.tsx',
    literal: '#000',
    reason: 'masque (`mask-image`) : seule l’opacité compte, pas la teinte',
  },
  {
    file: 'components/settings/SettingsAppearanceSection.tsx',
    literal: '#000',
    reason: 'masque (`mask-image`) de la vignette de thème',
  },
  {
    file: 'components/settings/SettingsAppearanceSection.tsx',
    literal: 'rgba(255,255,255,0.10)',
    reason: 'vignette Nuit du board `Reglages` : montre Nuit quel que soit le thème affiché',
  },
  {
    file: 'components/settings/SettingsAppearanceSection.tsx',
    literal: 'rgba(255,255,255,0.14)',
    reason: 'vignette Nuit du board `Reglages` : montre Nuit quel que soit le thème affiché',
  },
]

/** `color` y nomme un seuil (`data-color` du badge), pas une couleur affichée. */
const NAMED_EXCEPTIONS = new Set(['components/graph/CoverageSection.tsx'])

/** Valeurs des thèmes : seul endroit où une couleur s'écrit. */
const IGNORED_FILES = new Set(['theme/tokenValues.ts'])

/** Les commentaires citent des couleurs (raison d'un token, valeur d'avant) : ils ne s'affichent pas. */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1')
}

function sourceFiles(root: string): string[] {
  const files: string[] = []
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules' || name === 'test' || name === '__mocks__' || name === '__tests__') continue
      const path = join(dir, name)
      if (statSync(path).isDirectory()) walk(path)
      else if (/\.(tsx?|css)$/.test(name) && !/\.test\.tsx?$/.test(name) && !/\.d\.ts$/.test(name)) files.push(path)
    }
  }
  walk(root)
  return files
}

describe('couleurs en dur hors des tokens', () => {
  const root = join(__dirname, '..')
  const files = sourceFiles(root).map((path) => ({
    rel: relative(root, path).split(sep).join('/'),
    text: stripComments(readFileSync(path, 'utf8')),
  }))

  it('un triplet tiré d’un token passe, une couleur écrite non', () => {
    expect('rgba(var(--dg-ambiance-braise-wash), 0.05)'.match(COLOR)).toBeNull()
    expect('rgba(213, 128, 66, 0.05)'.match(COLOR)).toEqual(['rgba(213, 128, 66, 0.05)'])
  })

  it('parcourt bien le code', () => {
    expect(files.length).toBeGreaterThan(100)
  })

  it('aucune couleur hors de `tokenValues.ts` et des exceptions listées', () => {
    const found: string[] = []
    for (const { rel, text } of files) {
      if (IGNORED_FILES.has(rel)) continue
      for (const match of text.matchAll(COLOR)) {
        const allowed = EXCEPTIONS.some((e) => e.file === rel && e.literal === match[0])
        if (!allowed) found.push(`${rel} : ${match[0]}`)
      }
    }
    expect(found).toEqual([])
  })

  it('aucune couleur nommée dans un style (`white`, `orange`…)', () => {
    const NAMED = /\b(?:color|background(?:Color)?|border(?:Color)?|fill|stroke)\s*:\s*['"`](?:[^'"`]*\s)?(white|black|red|orange|green|blue|yellow|gray|grey|purple)\b/g
    const found: string[] = []
    for (const { rel, text } of files) {
      if (NAMED_EXCEPTIONS.has(rel)) continue
      for (const match of text.matchAll(NAMED)) found.push(`${rel} : ${match[0]}`)
    }
    expect(found).toEqual([])
  })

  it('chaque exception sert encore (sinon la retirer de la liste)', () => {
    const byFile = new Map(files.map(({ rel, text }) => [rel, text]))
    const stale = EXCEPTIONS.filter(({ file, literal }) => !byFile.get(file)?.includes(literal)).map(
      ({ file, literal }) => `${file} : ${literal}`,
    )
    expect(stale).toEqual([])
  })
})
