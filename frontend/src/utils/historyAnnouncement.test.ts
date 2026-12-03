import { describe, expect, it } from 'vitest'
import type { Node } from 'reactflow'
import { describeHistoryChange, MAX_ANNOUNCED_TEXT_LENGTH } from './historyAnnouncement'

function dialogue(id: string, data: Record<string, unknown>): Node {
  return { id, type: 'dialogueNode', position: { x: 0, y: 0 }, data: { id, ...data } }
}

describe('describeHistoryChange', () => {
  it('annonce la réplique restaurée', () => {
    const before = [dialogue('A', { line: 'Bonjour toi' })]
    const after = [dialogue('A', { line: 'Bonjour' })]
    expect(describeHistoryChange('undo', before, after)).toBe('Annulé : réplique — « Bonjour »')
  })

  it('nomme le locuteur de la réplique quand il est connu', () => {
    const before = [dialogue('A', { speaker: 'Grish', line: 'Bonjour toi' })]
    const after = [dialogue('A', { speaker: 'Grish', line: 'Bonjour' })]
    expect(describeHistoryChange('undo', before, after)).toBe('Annulé : réplique de Grish — « Bonjour »')
  })

  it('dit « Rétabli » pour un redo et nomme le locuteur ou le titre', () => {
    expect(
      describeHistoryChange('redo', [dialogue('A', { speaker: 'X' })], [dialogue('A', { speaker: 'Uresaïr' })]),
    ).toBe('Rétabli : locuteur — « Uresaïr »')
    expect(
      describeHistoryChange('undo', [dialogue('A', { title: 'b' })], [dialogue('A', { title: 'a' })]),
    ).toBe('Annulé : titre — « a »')
  })

  it('numérote la réponse à partir de 1', () => {
    const before = [dialogue('A', { choices: [{ text: 'Oui' }, { text: 'Non merci' }] })]
    const after = [dialogue('A', { choices: [{ text: 'Oui' }, { text: 'Non' }] })]
    expect(describeHistoryChange('undo', before, after)).toBe('Annulé : réponse 2 — « Non »')
  })

  it('dit « vidé » quand le texte restauré est vide', () => {
    expect(
      describeHistoryChange('undo', [dialogue('A', { line: 'abc' })], [dialogue('A', { line: '' })]),
    ).toBe('Annulé : réplique — vidé')
  })

  it('un texte fait d’espaces n’est pas « vidé »', () => {
    expect(
      describeHistoryChange('undo', [dialogue('A', { line: 'abc' })], [dialogue('A', { line: '  ' })]),
    ).toBe('Annulé : réplique — «    »')
  })

  it('tronque par points de code, sans couper un emoji', () => {
    const long = '😀'.repeat(130)
    const message = describeHistoryChange('undo', [dialogue('A', { line: '' })], [dialogue('A', { line: long })])
    expect(message).toBe(`Annulé : réplique — « ${'😀'.repeat(MAX_ANNOUNCED_TEXT_LENGTH)}… »`)
  })

  it('tronque le texte à 120 caractères', () => {
    const long = 'a'.repeat(200)
    const message = describeHistoryChange('undo', [dialogue('A', { line: '' })], [dialogue('A', { line: long })])
    expect(message).toBe(`Annulé : réplique — « ${'a'.repeat(MAX_ANNOUNCED_TEXT_LENGTH)}… »`)
  })

  it('compte les textes quand plusieurs changent', () => {
    const before = [dialogue('A', { line: 'x', speaker: 'y' }), dialogue('B', { line: 'z' })]
    const after = [dialogue('A', { line: 'x2', speaker: 'y2' }), dialogue('B', { line: 'z2' })]
    expect(describeHistoryChange('undo', before, after)).toBe('Annulé : 3 textes')
  })

  it('ne compte pas le nœud de test qui reprend le texte de son choix', () => {
    const test = (line: string): Node => ({
      id: 'test-node-A-choice-0',
      type: 'testNode',
      position: { x: 0, y: 0 },
      data: { line },
    })
    const before = [dialogue('A', { choices: [{ text: 'Tenter' }] }), test('Tenter')]
    const after = [dialogue('A', { choices: [{ text: 'Tente' }] }), test('Tente')]
    expect(describeHistoryChange('undo', before, after)).toBe('Annulé : réponse 1 — « Tente »')
  })

  it('reste sans texte pour un geste structurel', () => {
    const before = [dialogue('A', { line: 'a' }), dialogue('B', { line: 'b' })]
    const after = [dialogue('A', { line: 'a' })]
    expect(describeHistoryChange('undo', before, after)).toBe('Annulé')
    expect(describeHistoryChange('redo', after, before)).toBe('Rétabli')
  })
})
