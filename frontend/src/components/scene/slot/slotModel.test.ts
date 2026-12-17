/**
 * Place de l'emplacement à écrire à côté d'une carte : une carte élargie par la colonne des issues
 * d'un test (2026-12-17) le repousse d'autant, sinon il recouvrirait les issues.
 */
import { describe, expect, it } from 'vitest'
import { CARD_SLOT_GAP_PX, cardSlotOffset } from './slotModel'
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
