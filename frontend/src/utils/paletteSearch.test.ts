import { describe, expect, it } from 'vitest'
import { foldSearchQuery, foldSearchText, highlightSegments, textMatches } from './paletteSearch'

describe('paletteSearch', () => {
  it('replie accents et casse sans changer la longueur', () => {
    const text = "Écorché, l’Éthérée — ÇA 🦊"
    const folded = foldSearchText(text)
    expect(folded).toBe("ecorche, l'etheree — ca 🦊")
    expect(folded.length).toBe(text.length)
  })

  it('compare sans accents ni casse', () => {
    expect(textMatches('Les CICATRICES du forgeron', foldSearchQuery('  cicat '))).toBe(true)
    expect(textMatches('Varek l’Écorché', foldSearchQuery("l'ecor"))).toBe(true)
    expect(textMatches('rien', foldSearchQuery(''))).toBe(false)
  })

  it('surligne la correspondance dans le texte d’origine (accents gardés)', () => {
    expect(highlightSegments('Varek l’Écorché', foldSearchQuery('ecorch'))).toEqual([
      { text: 'Varek l’', highlight: false },
      { text: 'Écorch', highlight: true },
      { text: 'é', highlight: false },
    ])
  })

  it('sans correspondance : le texte tel quel', () => {
    expect(highlightSegments('Ouverture', foldSearchQuery('zz'))).toEqual([{ text: 'Ouverture', highlight: false }])
  })

  it('extrait : une ligne, 34 caractères avant coupés au mot, 70 après, bornés par …', () => {
    const line =
      "Ha. Vous parlerez de respect, et c'est justement lorsque l'on quémande des soins qu'on découvre les véritables prix.\nVous aviez le choix de laisser la cicatrice exister — je l'aurais honorée. Mais votre phrase est un refus timide déguisé en demande."
    const segments = highlightSegments(line, foldSearchQuery('cicat'), 'excerpt')
    const mark = segments.find((s) => s.highlight)
    expect(mark?.text).toBe('cicat')
    expect(segments[0].text.startsWith('…')).toBe(true)
    expect(segments[0].text).toBe('…aviez le choix de laisser la ')
    expect(segments[segments.length - 1].text.endsWith('…')).toBe(true)
    expect(segments.map((s) => s.text).join('')).not.toContain('\n')
    expect(segments[2].text.length).toBe(70 + 1)
  })

  it('extrait d’un texte court : ni « … » au début ni à la fin', () => {
    expect(highlightSegments('Une cicatrice.', foldSearchQuery('cicatrice'), 'excerpt')).toEqual([
      { text: 'Une ', highlight: false },
      { text: 'cicatrice', highlight: true },
      { text: '.', highlight: false },
    ])
  })
})
