import { describe, expect, it } from 'vitest'
import { applyChanges, diffTokens, diffWords, shiftChanges, tokenizeWords } from './wordDiff'

const ORIGINAL = "Vous ne cédez pas la toile, Maîtresse, vous la confiez à quelqu'un qui respecte la trame des cicatrices."

describe('tokenizeWords', () => {
  it('découpe mots, espaces et signes, et se recompose à l’identique', () => {
    const tokens = tokenizeWords("quelqu'un, *Il* — ok")
    expect(tokens).toEqual(["quelqu'un", ',', ' ', '*', 'Il', '*', ' ', '—', ' ', 'ok'])
    expect(tokens.join('')).toBe("quelqu'un, *Il* — ok")
  })
})

describe('diffWords', () => {
  it('regroupe les mots voisins remplacés en un changement', () => {
    const changes = diffWords('Vous ne cédez pas la toile, Maîtresse', 'Vous ne cédez rien, Maîtresse')
    expect(changes).toEqual([{ start: 14, end: 26, del: 'pas la toile', ins: 'rien' }])
  })

  it('accroche une insertion pure à sa position', () => {
    const changes = diffWords('vous confiez à', "vous confiez l'objet à")
    expect(changes).toHaveLength(1)
    expect(changes[0].start).toBe(changes[0].end)
    expect(changes[0].ins.trim()).toBe("l'objet")
  })

  it('applique tous les changements pour retrouver le remplacement', () => {
    const replacement = "Vous ne cédez rien, Maîtresse : vous confiez l'objet à quelqu'un qui respecte ses cicatrices."
    const changes = diffWords(ORIGINAL, replacement)
    expect(changes.length).toBeGreaterThan(1)
    expect(applyChanges(ORIGINAL, changes, changes.length)).toBe(replacement)
  })

  it('applique les n premiers changements seulement', () => {
    const replacement = 'Vous ne cédez rien, Maîtresse, vous la confiez à un artisan qui respecte la trame des cicatrices.'
    const changes = diffWords(ORIGINAL, replacement)
    expect(changes).toHaveLength(2)
    const partial = applyChanges(ORIGINAL, changes, 1)
    expect(partial).toContain('cédez rien')
    expect(partial).toContain("à quelqu'un")
    expect(applyChanges(ORIGINAL, changes, 0)).toBe(ORIGINAL)
  })

  it('ne rend aucun changement pour un texte identique', () => {
    expect(diffWords(ORIGINAL, ORIGINAL)).toEqual([])
  })

  it('garde l’aller-retour exact avec des astérisques et des sauts de ligne', () => {
    const original = '*Il pose la lime.*\nBon. Allez-y.'
    const replacement = '*Il lâche la lime.*\nBien. Allez.'
    const changes = diffWords(original, replacement)
    expect(applyChanges(original, changes, changes.length)).toBe(replacement)
  })
})

describe('diffTokens', () => {
  it('aligne par l’égalité donnée', () => {
    const word = (text: string, narration = false) => ({ text, narration })
    const equals = (a: ReturnType<typeof word>, b: ReturnType<typeof word>) =>
      a.text === b.text && a.narration === b.narration
    const ops = diffTokens([word('oui'), word('non')], [word('oui', true), word('non')], equals)
    expect(ops.filter((op) => op.kind === 'equal').map((op) => op.token.text)).toEqual(['non'])
    expect(ops.filter((op) => op.kind !== 'equal')).toHaveLength(2)
  })
})

describe('shiftChanges', () => {
  it('replace les positions dans le texte entier', () => {
    const shifted = shiftChanges([{ start: 0, end: 3, del: 'pas', ins: 'rien' }], 10)
    expect(shifted).toEqual([{ start: 10, end: 13, del: 'pas', ins: 'rien' }])
  })
})
