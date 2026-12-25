import { describe, expect, it } from 'vitest'
import { isForbiddenNpc, isPlayableCharacter } from './sceneDramatis'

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
})
