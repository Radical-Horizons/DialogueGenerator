// @vitest-environment node
/**
 * Story 18.9 (absorbe 14.2) : l'anneau de focus tient 3:1 (WCAG 1.4.11) sur chaque fond voisin
 * d'une carte et d'un bloc du Script, en Nuit ; la valeur Papier est consignée au README § 10.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { nightTokens } from './tokenValues'
import { redesignFocus } from './redesignTokens'

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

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
    expect(contrast(nightTokens.focus.ring, background)).toBeGreaterThanOrEqual(3)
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
      expect(contrast(paper, background)).toBeGreaterThanOrEqual(3)
    }
  })
})
