/**
 * Inventaire (story 11.3) : un bouton sans mot visible porte un `aria-label`, que `IconNames` affiche,
 * et pas de `title`, qui ouvrirait une seconde bulle.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { hasWord } from '../../../utils/iconButtonName'

const COMPONENTS = join(__dirname, '../..')
/** Dossiers rendus dans la scène ouverte. */
const FOLDERS = ['scene', 'graph', 'context', 'shared', 'unityDialogues', 'help', 'generation']
const BUTTON_TAGS = new Set(['button', 'a', 'Link', 'HelpLink'])

interface Finding {
  where: string
  fault: 'sans nom' | 'title en double'
}

/** `true` : un mot peut s'afficher. Une valeur calculée est laissée au composant qui la fournit. */
function showsWord(node: ts.Node): boolean {
  if (ts.isJsxText(node) || ts.isStringLiteralLike(node)) return hasWord(node.text)
  if (ts.isJsxAttributes(node)) return false
  if (ts.isJsxElement(node)) return node.children.some(showsWord)
  if (ts.isJsxSelfClosingElement(node)) return !/^svg$|Icon$|Glyph$/.test(node.tagName.getText())
  if (ts.isJsxFragment(node)) return node.children.some(showsWord)
  if (ts.isJsxExpression(node)) return node.expression ? showsWord(node.expression) : false
  if (ts.isParenthesizedExpression(node)) return showsWord(node.expression)
  if (ts.isConditionalExpression(node)) return showsWord(node.whenTrue) || showsWord(node.whenFalse)
  if (ts.isBinaryExpression(node)) return showsWord(node.right)
  return !(ts.isNumericLiteral(node) || node.kind === ts.SyntaxKind.NullKeyword)
}

export function iconButtonFaults(fileName: string, source: string): Finding[] {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const faults: Finding[] = []
  const visit = (node: ts.Node) => {
    const opening = ts.isJsxElement(node) ? node.openingElement : ts.isJsxSelfClosingElement(node) ? node : null
    if (opening && BUTTON_TAGS.has(opening.tagName.getText())) {
      const attributes = opening.attributes.properties
      const has = (name: string) => attributes.some((a) => ts.isJsxAttribute(a) && a.name.getText() === name)
      if (!(ts.isJsxElement(node) && node.children.some(showsWord))) {
        const where = `${fileName}:${file.getLineAndCharacterOfPosition(node.getStart()).line + 1}`
        if (!has('aria-label')) faults.push({ where, fault: 'sans nom' })
        if (has('title')) faults.push({ where, fault: 'title en double' })
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return faults
}

const sources = FOLDERS.flatMap((folder) =>
  readdirSync(join(COMPONENTS, folder), { recursive: true, encoding: 'utf8' })
    .filter((path) => path.endsWith('.tsx') && !path.endsWith('.test.tsx'))
    .map((path) => join(COMPONENTS, folder, path)),
)

describe('boutons sans texte', () => {
  it('chacun a un nom, et un seul', () => {
    expect(sources.length).toBeGreaterThan(200)
    const faults = sources.flatMap((path) =>
      iconButtonFaults(relative(COMPONENTS, path).replaceAll('\\', '/'), readFileSync(path, 'utf8')),
    )
    expect(faults).toEqual([])
  })

  it.each([
    ['<button onClick={f}>×</button>', 'sans nom'],
    ['<button><SearchIcon /></button>', 'sans nom'],
    ["<button>{open ? '▾' : '▸'}</button>", 'sans nom'],
    ['<button {...chainStopProps}>×</button>', 'sans nom'],
    ['<button aria-label="Fermer" title="Fermer">×</button>', 'title en double'],
  ])('%s est refusé : %s', (jsx, fault) => {
    expect(iconButtonFaults('x.tsx', jsx).map((found) => found.fault)).toEqual([fault])
  })

  it.each(['<button>Fermer</button>', '<button aria-label="Fermer">×</button>', '<button>{label}</button>'])(
    '%s est accepté',
    (jsx) => {
      expect(iconButtonFaults('x.tsx', jsx)).toEqual([])
    },
  )
})
