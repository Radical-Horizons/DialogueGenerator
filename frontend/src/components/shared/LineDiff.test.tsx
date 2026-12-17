/**
 * Diff mot à mot de deux répliques (story 20.21) : retiré barré, ajouté teinté, narration gardée.
 */
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { LineDiff, LineDiffLegend } from './LineDiff'
import { lineDiffCounts } from '../../utils/wordDiff'

describe('LineDiff (story 20.21)', () => {
  it('barre le retiré et teinte l’ajouté', () => {
    const { container } = render(<LineDiff before="Je répare la vieille caravane." after="Je répare toute la caravane, Maîtresse." />)
    const ins = [...container.querySelectorAll('[data-rewrite="ins"]')].map((el) => el.textContent)
    expect(ins.join('|')).toContain('toute')
    expect(ins.join('|')).toContain('Maîtresse')
    expect([...container.querySelectorAll('[data-rewrite="del"]')].map((el) => el.textContent).join('')).toContain('vieille')
  })

  it('garde la narration en passage à part', () => {
    const { container } = render(<LineDiff before="*Il sourit.* Bien." after="*Il sourit.* Très bien." />)
    expect(container.querySelector('[data-segment="narration"]')?.textContent).toBe('Il sourit.')
    expect(container.querySelector('[data-rewrite="ins"]')?.textContent).toContain('Très')
  })

  it('compte les mots retirés et ajoutés, sans les espaces ni la ponctuation', () => {
    expect(lineDiffCounts('Halte, voyageur !', 'Halte, mon ami voyageur !')).toEqual({ removed: 0, added: 2 })
    expect(lineDiffCounts('Un deux trois.', 'Un trois.')).toEqual({ removed: 1, added: 0 })
    expect(lineDiffCounts('Pareil.', 'Pareil.')).toEqual({ removed: 0, added: 0 })
  })

  it('légende « barré / teinté »', () => {
    render(<LineDiffLegend />)
    expect(screen.getByText('barré').tagName).toBe('DEL')
    expect(screen.getByText('teinté').tagName).toBe('INS')
    expect(screen.getByTestId('line-diff-legend').textContent).toContain('retiré depuis')
  })
})
