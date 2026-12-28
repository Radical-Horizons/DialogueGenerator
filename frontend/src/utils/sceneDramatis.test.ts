import { describe, expect, it } from 'vitest'
import { isForbiddenNpc, isPlayableCharacter, possessedCharacter } from './sceneDramatis'

describe('sceneDramatis', () => {
  it('recognizes playable characters including L’Éthérée', () => {
    expect(isPlayableCharacter("L'Éthérée")).toBe(true)
    expect(isPlayableCharacter('Uresaïr')).toBe(true)
  })

  it('forbids L’Éthérée as NPC', () => {
    expect(isForbiddenNpc("L'Éthérée")).toBe(true)
    expect(isForbiddenNpc('L’Éthérée')).toBe(true)
    expect(isForbiddenNpc('Uresaïr')).toBe(false)
  })

  it.each([
    ['PJ de la fiche possédable', 'Uresaïr', ['Vethraak'], 'Uresaïr'],
    ['PJ Éthérée : premier possédable parmi les PNJ', 'L’Éthérée', ['Grish', 'Eonundé', 'Uresaïr'], 'Eonundé'],
    ['PJ absent, nom complet', null, ['Eonundé Alinen-Egan'], 'Eonundé Alinen-Egan'],
    ['personne de possédable', 'L’Éthérée', ['Grish'], null],
  ])('PJ possédé — %s', (_, player, npcs, expected) => {
    expect(possessedCharacter(player, npcs)).toBe(expected)
  })
})
