import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { DialogueLineText } from './DialogueLineText'

function passages(text: string) {
  const { container } = render(<DialogueLineText text={text} />)
  return Array.from(container.querySelectorAll<HTMLElement>('[data-segment]')).map((span) => ({
    kind: span.dataset.segment,
    text: span.textContent,
    fontStyle: span.style.fontStyle,
  }))
}

describe('DialogueLineText', () => {
  it('met la narration en italique et la parole en romain, sans astérisque', () => {
    expect(passages('*Il se lève.*\n\n« Oui. »')).toEqual([
      { kind: 'narration', text: 'Il se lève.', fontStyle: 'italic' },
      { kind: 'speech', text: '« Oui. »', fontStyle: '' },
    ])
  })

  it('montre tel quel un astérisque sans fermeture, en parole', () => {
    expect(passages('« Oui. » *Il pose')).toEqual([
      { kind: 'speech', text: '« Oui. » *Il pose', fontStyle: '' },
    ])
  })

  it('narrationStyle s’ajoute au style de la narration seulement', () => {
    const { container } = render(
      <DialogueLineText text={'« Oui. » *Il se lève.*'} narrationStyle={{ fontStyle: 'normal', fontSize: '15px' }} />,
    )
    const narration = container.querySelector<HTMLElement>('[data-segment="narration"]')!
    const speech = container.querySelector<HTMLElement>('[data-segment="speech"]')!
    expect(narration.style.fontStyle).toBe('normal')
    expect(narration.style.fontSize).toBe('15px')
    expect(speech.style.fontSize).toBe('')
  })

  it('ne rend aucun passage pour des espaces seuls', () => {
    expect(passages('  ')).toEqual([])
  })

  it('ancre chaque passage à la position de son texte dans la réplique brute', () => {
    const line = '*Il se lève.*\n\n« Oui. »'
    const { container } = render(<DialogueLineText text={line} />)
    const starts = Array.from(container.querySelectorAll<HTMLElement>('[data-segment]')).map(
      (span) => Number(span.dataset.textStart),
    )
    expect(starts).toEqual([1, line.indexOf('«')])
  })

  it('ancre après les espaces de bordure, dans la didascalie comme dans la parole', () => {
    const line = '*  Il*  « Oui »'
    const { container } = render(<DialogueLineText text={line} />)
    const starts = Array.from(container.querySelectorAll<HTMLElement>('[data-segment]')).map(
      (span) => Number(span.dataset.textStart),
    )
    expect(starts).toEqual([line.indexOf('Il'), line.indexOf('«')])
  })
})
