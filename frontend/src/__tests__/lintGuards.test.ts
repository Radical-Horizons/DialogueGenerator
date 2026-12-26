/** Les verrous ESLint maison refusent aussi la forme détournée (condition, `setProperty`, zéro). */
import { resolve } from 'node:path'
import { ESLint } from 'eslint'
import { describe, expect, it } from 'vitest'

const eslint = new ESLint({ cwd: resolve(__dirname, '../..') })

async function refusals(code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: 'src/components/shared/LintCase.tsx' })
  return result.messages
    .filter((message) => message.ruleId === 'no-restricted-syntax' || message.fatal)
    .map((message) => message.message)
}

const inStyle = (style: string) => `export const LintCase = ({ open }: { open: boolean }) => <div style={{ ${style} }}>{open}</div>`
const inHover = (body: string) =>
  `export const LintCase = ({ row }: { row: HTMLElement }) => <button onMouseEnter={(ev) => { ${body} }}>{row.id}</button>`

describe('couches', () => {
  it.each([
    ['directe', inStyle('zIndex: 9999')],
    ['sous condition', inStyle('zIndex: open ? 9999 : 5')],
    ['en repli', inStyle('zIndex: Number(open) || 40')],
    ['par défaut d’une prop', 'export const LintCase = ({ zIndex = 1200 }: { zIndex?: number }) => <div style={{ zIndex }} />'],
    ['en constante', 'export const OVERLAY_Z = 1200'],
    ['écrite sur l’élément', "export function raise(el: HTMLElement) { el.style.zIndex = '1200' }"],
  ])('valeur %s : refusée', async (_name, code) => {
    expect(await refusals(code)).toEqual([expect.stringContaining('src/theme/layers.ts')])
  })

  it('un ordre local et un nom de l’échelle passent', async () => {
    expect(await refusals(inStyle('zIndex: open ? 9 : 1'))).toEqual([])
    expect(await refusals(`import { layer } from '../../theme/layers'\n${inStyle('zIndex: open ? layer.modal : 1')}`)).toEqual([])
  })
})

describe('anneau de focus', () => {
  it.each(["outline: 'none'", "outline: open ? undefined : 'none'", 'outline: 0'])('%s : refusé', async (style) => {
    expect(await refusals(inStyle(style))).toEqual([expect.stringContaining('dg-focus-panel')])
  })
})

describe('survol', () => {
  it.each([
    "ev.currentTarget.style.color = 'red'",
    "ev.currentTarget.style.setProperty('color', 'red')",
    "Object.assign(ev.currentTarget.style, { color: 'red' })",
    "row.style.color = 'red'",
    "row.style.setProperty('color', 'red')",
  ])('%s : refusé', async (body) => {
    expect(await refusals(inHover(body))).toContainEqual(expect.stringContaining('dg-menu-item'))
  })
})
