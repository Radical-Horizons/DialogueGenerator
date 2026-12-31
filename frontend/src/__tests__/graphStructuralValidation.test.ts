import { describe, it, expect } from 'vitest'
import { getValidationHighlightKind } from '../utils/graphStructuralValidation'

describe('graphStructuralValidation', () => {
  it('FR36 : types structurels (rouge canvas)', () => {
    expect(getValidationHighlightKind(['missing_stable_id'])).toBe('structural')
    expect(getValidationHighlightKind(['orphan_node'])).toBeNull()
    expect(getValidationHighlightKind(['missing_display_name'])).toBeNull()
  })

  it('getValidationHighlightKind : structure prioritaire sur complétude', () => {
    expect(getValidationHighlightKind(['missing_dialogue_text'])).toBe('content')
    expect(getValidationHighlightKind(['missing_test'])).toBe('content')
    expect(getValidationHighlightKind(['missing_stable_id', 'missing_dialogue_text'])).toBe(
      'structural'
    )
    expect(getValidationHighlightKind(['broken_reference'])).toBe('structural')
    expect(getValidationHighlightKind(['dialogue_flag_undeclared'])).toBe('structural')
  })

  it('getValidationHighlightKind : lore (FR38) après complétude, sous structure', () => {
    expect(getValidationHighlightKind(['lore_contradiction_explicit'])).toBe('lore')
    expect(getValidationHighlightKind(['lore_contradiction_potential'])).toBe('lore')
    expect(getValidationHighlightKind(['lore_potential_ambiguity'])).toBe('lore')
    expect(
      getValidationHighlightKind(['missing_stable_id', 'lore_contradiction_explicit'])
    ).toBe('structural')
    expect(
      getValidationHighlightKind(['missing_dialogue_text', 'lore_contradiction_explicit'])
    ).toBe('content')
  })
})
