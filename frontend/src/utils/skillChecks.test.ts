import { describe, expect, it } from 'vitest'

import { evaluateSkillCheck, formatSkillCheckSummary } from './skillChecks'

describe('skillChecks', () => {
  const check = { attributeId: 'Sociabilité', skillId: 'Tromperie', dc: 7 }

  it('formate un test avec score et DD lisibles', () => {
    const result = evaluateSkillCheck(check, { attributes: { Sociabilité: 4 }, skills: { Tromperie: 3 } })
    expect(formatSkillCheckSummary(check, result)).toBe('Sociabilité + Tromperie vs DD 7 : score 7, succès')
  })

  it('range la marge dans l’une des quatre issues', () => {
    const issueAt = (score: number) =>
      evaluateSkillCheck(check, { attributes: { Sociabilité: score }, skills: {} }).issue
    expect([12, 11, 7, 6, 3, 2].map(issueAt)).toEqual([
      'succès_critique',
      'succès',
      'succès',
      'échec',
      'échec',
      'échec_critique',
    ])
  })
})
