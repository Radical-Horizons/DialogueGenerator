import { describe, expect, it } from 'vitest'
import { caretAfterRestore } from './restoredCaret'

describe('caretAfterRestore', () => {
  it('ajout en fin annulé : curseur en fin du texte restauré', () => {
    expect(caretAfterRestore('Bonjour toi', 'Bonjour')).toBe(7)
  })

  it('saisie au milieu annulée : curseur là où elle commençait', () => {
    expect(caretAfterRestore('Hello XX world', 'Hello world')).toBe(6)
  })

  it('redo d’une saisie au milieu : curseur après le texte rétabli', () => {
    expect(caretAfterRestore('Hello world', 'Hello XX world')).toBe(9)
  })

  it('texte répété : le suffixe commun ne mord pas sur le préfixe', () => {
    expect(caretAfterRestore('aa', 'aaa')).toBe(3)
    expect(caretAfterRestore('aaa', 'aa')).toBe(2)
  })

  it('texte identique ou vidé', () => {
    expect(caretAfterRestore('abc', 'abc')).toBe(3)
    expect(caretAfterRestore('abc', '')).toBe(0)
  })
})
