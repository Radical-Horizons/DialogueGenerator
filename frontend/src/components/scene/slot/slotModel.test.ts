/**
 * Place de l'emplacement à écrire à côté d'une carte : une carte élargie par la colonne des issues
 * d'un test (2026-12-17) le repousse d'autant, sinon il recouvrirait les issues.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { useGraphStore } from '../../../store/graphStore'
import { CARD_SLOT_GAP_PX, cardSlotOffset, nothingToWriteMessage } from './slotModel'
import { OUTCOME_COLUMN_PX, TEXT_CARD_WIDTH } from '../../../utils/textCardLayout'

describe('cardSlotOffset', () => {
  it('sans suite à placer : juste à droite de la carte, à sa largeur réelle', () => {
    expect(cardSlotOffset(null, [])).toEqual({ left: TEXT_CARD_WIDTH + CARD_SLOT_GAP_PX, top: 0 })
    expect(cardSlotOffset(null, [], TEXT_CARD_WIDTH + OUTCOME_COLUMN_PX)).toEqual({
      left: TEXT_CARD_WIDTH + OUTCOME_COLUMN_PX + CARD_SLOT_GAP_PX,
      top: 0,
    })
  })
})

describe('nothingToWriteMessage', () => {
  const ALL = 'Toutes les réponses ont déjà une suite.'
  const linked = { choiceId: 'c-lie', text: 'Entrer.', targetNode: 'node-1' }
  const ending = { choiceId: 'c-fin', text: 'Partir.', targetNode: 'END', intendedEnd: true }
  const open = { choiceId: 'c-libre', text: 'Attendre.' }
  const outcomes = {
    testCriticalFailureNode: 'node-1',
    testFailureNode: 'node-1',
    testSuccessNode: 'node-1',
    testCriticalSuccessNode: 'node-1',
  }
  const tested = { choiceId: 'c-test', text: 'Forcer.', test: 'Force:12', ...outcomes }

  afterEach(() => useGraphStore.getState().resetGraph())

  it.each([
    ['toutes reliées', { choices: [linked, tested] }, null, ALL],
    ['une reliée, une qui termine', { choices: [linked, ending] }, null, ALL],
    ['toutes terminent la scène', { choices: [ending] }, null, 'Cette réplique termine la scène.'],
    ['sans réponse, suite reliée', { nextNode: 'node-1' }, null, 'Cette réplique a déjà une suite.'],
    ['test écrit, une autre réponse ouverte', { choices: [tested, open] }, 0, 'Cette réponse a déjà une suite.'],
    ['test écrit, rien d’autre d’ouvert', { choices: [tested, linked] }, 0, ALL],
  ])('%s', (_label, data, choiceIndex, message) => {
    const node = (id: string, extra: object) => ({ id, type: 'dialogueNode', position: { x: 0, y: 0 }, data: { id, ...extra } })
    useGraphStore.setState({ nodes: [node('START', data), node('node-1', {})] })
    expect(nothingToWriteMessage('START', choiceIndex)).toBe(message)
  })
})
