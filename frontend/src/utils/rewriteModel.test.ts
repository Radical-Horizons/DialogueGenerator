import { describe, expect, it } from 'vitest'
import { acceptedRange, changesOf, textWithChanges } from './rewriteModel'

const baseText = '*Elle rit.* Entre donc, voyageur.'
const start = baseText.indexOf('Entre')
const range = { baseText, start, end: baseText.length }

describe('réécriture d’une plage', () => {
  const proposal = 'Entre vite, étranger.'
  const changes = changesOf(range, proposal)

  it('les changements se placent dans le texte entier, hors de ce qui n’est pas choisi', () => {
    expect(changes.length).toBeGreaterThan(1)
    expect(changes.every((change) => change.start >= start)).toBe(true)
  })

  it('aucun, un, puis tous les changements écrits : le reste du texte ne bouge pas', () => {
    expect(textWithChanges({ baseText, changes }, 0)).toBe(baseText)
    expect(textWithChanges({ baseText, changes }, 1)).toBe('*Elle rit.* Entre vite, voyageur.')
    expect(textWithChanges({ baseText, changes }, changes.length)).toBe(`*Elle rit.* ${proposal}`)
  })

  it('acceptée, la plage a la longueur de la proposition affichée', () => {
    const { start: from, end } = acceptedRange({ proposals: ['Autre.', proposal], index: 1, start })
    expect(textWithChanges({ baseText, changes }, changes.length).slice(from, end)).toBe(proposal)
  })
})
