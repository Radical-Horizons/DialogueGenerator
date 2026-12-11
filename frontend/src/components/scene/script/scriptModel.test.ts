/** « → NOM » d'une réponse dans une scène à deux PNJ (story 20.10, board `Etats` 07). */
import { describe, expect, it } from 'vitest'
import { choiceNextSpeaker, nextSpeakerLabel } from './scriptModel'

const speakers: Record<string, unknown> = {
  'node-korga': 'Korga',
  'node-grish': '  grish  ',
  'node-sans-nom': '',
  'node-brut': 42,
}
const speakerOf = (id: string) => speakers[id]

describe('choiceNextSpeaker', () => {
  it('suite écrite par un autre locuteur : son nom', () => {
    expect(choiceNextSpeaker({ text: 'Et Korga ?', targetNode: 'node-korga' }, 'Grish', speakerOf)).toBe('Korga')
    expect(nextSpeakerLabel("Grish T'vok")).toBe("→ GRISH T'VOK")
  })

  it.each([
    ['réponse vide', { text: '', targetNode: 'node-korga' }],
    ['fin voulue', { text: 'Adieu.', targetNode: 'END', intendedEnd: true }],
    ['réponse testée', { text: 'Réparez.', test: 'Raison+Artisanat:12', testSuccessNode: 'node-korga' }],
    ['suite à écrire', { text: 'Et ensuite ?' }],
    ['cible END', { text: 'Fin.', targetNode: 'END' }],
    ['même locuteur, casse et espaces différents', { text: 'Encore.', targetNode: 'node-grish' }],
    ['locuteur vide', { text: 'Qui ?', targetNode: 'node-sans-nom' }],
    ['locuteur non textuel dans le document brut', { text: 'Quoi ?', targetNode: 'node-brut' }],
    ['réplique absente', { text: 'Où ?', targetNode: 'node-disparue' }],
  ])('%s : rien', (_label, choice) => {
    expect(choiceNextSpeaker(choice, 'Grish', speakerOf)).toBeNull()
  })
})
