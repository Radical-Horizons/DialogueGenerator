import { describe, expect, it } from 'vitest'
import { formatContextScorePercent } from './contextRelevanceFormat'

describe('contextRelevanceFormat', () => {
  it('formats score with percent and nbsp-like spacing', () => {
    expect(formatContextScorePercent(72.4)).toBe('72 %')
  })

  it('handles NaN', () => {
    expect(formatContextScorePercent(Number.NaN)).toBe('—')
  })
})
