// @vitest-environment node
/**
 * Story 18.9 (absorbe 14.2) : l'anneau de focus tient 3:1 (WCAG 1.4.11) sur chaque fond voisin
 * d'une carte et d'un bloc du Script, en Nuit ; la valeur Papier est consignée au README § 10.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { contrast } from './contrast'
import { nightTokens } from './tokenValues'
import { redesignFocus } from './redesignTokens'

describe('token `focus` (story 18.9)', () => {
  it('se lit en variable CSS par `redesignTokens`', () => {
    expect(redesignFocus.ring).toBe('var(--dg-focus-ring)')
  })

  it.each([
    ['canvas', nightTokens.surface.canvas],
    ['carte', nightTokens.surface.node],
    ['en-tête de carte', nightTokens.surface.nodeHeader],
    ['en-tête de carte sélectionnée', nightTokens.surface.nodeHeaderSelected],
    ['fond du Script', nightTokens.surface.base],
    ['champ ouvert', nightTokens.surface.panel],
  ])('Nuit : ≥ 3:1 sur le fond « %s »', (_name, background) => {
    expect(contrast(nightTokens.focus.ring, background, nightTokens.surface.base)).toBeGreaterThanOrEqual(3)
  })

  it('Papier : valeur consignée au README § 10, ≥ 3:1 sur ses fonds', () => {
    const readme = readFileSync(
      fileURLToPath(new URL('../../../docs/design/refonte-scene/README.md', import.meta.url)),
      'utf8'
    )
    const row = readme.split('\n').find((line) => line.startsWith('| anneau de focus'))
    expect(row).toBeDefined()
    const paper = row?.match(/#[0-9a-f]{6}/i)?.[0] ?? ''
    for (const background of ['#f5f2ea', '#fbfaf6', '#ebe6da']) {
      expect(contrast(paper, background, background)).toBeGreaterThanOrEqual(3)
    }
  })
})
