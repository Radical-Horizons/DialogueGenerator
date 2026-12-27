import { describe, expect, it } from 'vitest'
import { isForbiddenNpc, isPlayableCharacter } from './sceneDramatis'
import { comparableText } from './textFolding'

describe('comparableText', () => {
  it.each(["L'Éthérée", 'L’Éthérée', 'l‘ethérée', "  L'E\u0301the\u0301re\u0301e ", 'Lʼéthérée'])(
    '%s est le même nom que « L\'Éthérée »',
    (written) => {
      expect(comparableText(written)).toBe("l'etheree")
    },
  )

  it('l’apostrophe typographique ne change ni un PJ ni le refus d’un PNJ', () => {
    expect(isPlayableCharacter('L’Éthérée')).toBe(true)
    expect(isForbiddenNpc('L’Éthérée')).toBe(true)
  })
})
