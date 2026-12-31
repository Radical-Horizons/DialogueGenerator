import { describe, expect, it } from 'vitest'
import { HIGH_TEXT_MIN, TEXT_MIN, contrast, parseColor } from '../../theme/contrast'
import { redesignState } from '../../theme/redesignTokens'
import { nightHighTokens, nightTokens, paperHighTokens, paperTokens } from '../../theme/tokenValues'
import { PENDING_ON_HEADER_COLOR, PENDING_ON_HEADER_SHARE } from './outcomeColors'

/** Ce que rend `color-mix(in srgb, …)`. */
const mixed = (color: string, share: number, other: string) => {
  const [a, b] = [parseColor(color), parseColor(other)]
  return `rgba(${[0, 1, 2].map((i) => (a[i] * share + b[i] * (100 - share)) / 100).join(', ')}, 1)`
}

describe('« À valider » sur l’en-tête d’une carte', () => {
  it('part de l’orange des autres écrans', () => {
    expect(PENDING_ON_HEADER_COLOR).toContain(redesignState.pending)
  })

  it.each([
    ['Nuit', nightTokens, {}, TEXT_MIN],
    ['Papier', paperTokens, {}, TEXT_MIN],
    ['Nuit élevé', nightTokens, nightHighTokens, HIGH_TEXT_MIN],
    ['Papier élevé', paperTokens, paperHighTokens, HIGH_TEXT_MIN],
  ] as const)('%s : lisible sur la carte normale et sélectionnée', (_name, theme, high, min) => {
    const { surface, state, text } = high as Partial<Record<'surface' | 'state' | 'text', Record<string, string>>>
    const headers = { ...theme.surface, ...surface }
    const color = mixed(state?.pending ?? theme.state.pending, PENDING_ON_HEADER_SHARE, text?.strong ?? theme.text.strong)
    for (const header of [headers.nodeHeader, headers.nodeHeaderSelected]) {
      expect(contrast(color, header, headers.canvas), header).toBeGreaterThanOrEqual(min)
    }
  })
})
