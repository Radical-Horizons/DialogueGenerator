import { describe, expect, it } from 'vitest'
import { countDocumentWords, countSceneWords, countWords, formatSceneReading, readingMinutes } from './sceneWordCount'

describe('sceneWordCount (barre d’état, story 20.5)', () => {
  it('compte les mots Unicode, chiffres et _ compris, sans la ponctuation ni les didascalies en double', () => {
    expect(countWords("Ah. Je m'appelle Grish T'vok — 3 anneaux, *il sourit*.")).toBe(11)
    expect(countWords('Œuvre déjà-vue snake_case 42')).toBe(5)
    expect(countWords('   …  — ')).toBe(0)
    expect(countWords(undefined)).toBe(0)
    expect(countWords(42)).toBe(0)
  })

  it('additionne répliques et réponses des seuls nœuds de dialogue', () => {
    const nodes = [
      { id: 'START', type: 'dialogueNode', data: { line: 'Bonjour à vous', choices: [{ text: 'Salut' }, { text: '' }, {}] } },
      { id: 'test-node-START-choice-0', type: 'testNode', data: { line: 'ne compte pas', choices: [{ text: 'non plus' }] } },
      { id: 'END', type: 'endNode', data: {} },
      { id: 'legacy', data: { line: 'Sans type' } },
    ]
    expect(countSceneWords(nodes)).toBe(6)
    const edited = nodes.map((n) => (n.id === 'START' ? { ...n, data: { ...n.data, line: 'Bonjour' } } : n))
    expect(countSceneWords(edited)).toBe(4)
  })

  it('compte les nœuds du document Unity (répliques et réponses)', () => {
    const nodes = [
      { id: 'START', line: 'Bonjour à vous', choices: [{ text: 'Salut' }, { text: '' }, {}] },
      { id: 'node-1', line: '*Il sourit.* Bien.' },
      null,
    ]
    expect(countDocumentWords(nodes)).toBe(7)
    expect(countDocumentWords(undefined)).toBe(0)
  })

  it('lit à 200 mots par minute, jamais « 0 min » pour une scène écrite', () => {
    expect(readingMinutes(0)).toBe(0)
    expect(readingMinutes(12)).toBe(1)
    expect(readingMinutes(3887)).toBe(19)
    expect(readingMinutes(450)).toBe(2)
  })

  it('formate comme le board : « 3 887 MOTS · ≈ 19 MIN »', () => {
    expect(formatSceneReading(3887)).toBe('3 887 MOTS · ≈ 19 MIN')
    expect(formatSceneReading(1)).toBe('1 MOT · ≈ 1 MIN')
    expect(formatSceneReading(0)).toBe('0 MOTS · ≈ 0 MIN')
  })
})
