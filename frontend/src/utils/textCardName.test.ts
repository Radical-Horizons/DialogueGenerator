import { describe, expect, it } from 'vitest'
import { textCardName } from './textCardLayout'

const name = (data: object, id = 'n1') => textCardName({ id, data })
const choices = (n: number) => Array.from({ length: n }, () => ({ text: 'Oui' }))

describe('nom d’une carte au lecteur d’écran', () => {
  it.each([
    [{ title: 'Rencontre', speaker: 'Grish', line: 'Bonjour', choices: choices(4) }, 'Rencontre, Grish, 4 réponses'],
    [{ title: ' ', speaker: 'Grish', line: 'Bonjour', choices: choices(1) }, 'Sans titre, Grish, 1 réponse'],
    [{ speaker: 'Grish', line: '  ' }, 'Sans titre, Grish, réplique vide, aucune réponse'],
    [{ title: 'Rencontre', line: 'Bonjour' }, 'Rencontre, Locuteur à préciser, aucune réponse'],
    // `displayName` est un résumé de la réplique ou de l'issue, jamais le locuteur.
    [{ displayName: 'Bonjour', speaker: 'Grish', line: 'Bonjour' }, 'Sans titre, Grish, aucune réponse'],
  ])('%o', (data, expected) => expect(name(data)).toBe(expected))

  it('première carte sans titre : « Ouverture »', () => {
    expect(name({ speaker: 'Grish', line: 'Bonjour' }, 'START')).toBe('Ouverture, Grish, aucune réponse')
  })
})
