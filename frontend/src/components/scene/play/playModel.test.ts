/**
 * Vue Jouer (story 20.24) : libellés du board — pastille, ligne de résolution, trace.
 */
import { describe, expect, it } from 'vitest'
import { resolutionScoreLabel, resolutionTestLabel, speakerInitials, traceSub } from './playModel'
import type { PlayResolution, ReplayedStep } from '../../../utils/playthroughReplay'

const resolution = (over: Partial<PlayResolution> = {}): PlayResolution => ({
  test: 'Raison+Artisanat:12',
  detail: { attribute: 'Raison', skill: 'Artisanat', a: 8, b: 6, score: 14, dc: 12, issue: 'succès' },
  calculated: 2,
  outcome: 2,
  forced: false,
  ...over,
})

describe('playModel (story 20.24)', () => {
  it('pastille : deux initiales, un sigle court gardé entier', () => {
    expect(speakerInitials('Grish T’vok')).toBe('GT')
    expect(speakerInitials('Uresaïr')).toBe('U')
    expect(speakerInitials('PJ')).toBe('PJ')
    expect(speakerInitials('L’Éthérée')).toBe('É')
    expect(speakerInitials("d'Arvel Keth")).toBe('AK')
    expect(speakerInitials('')).toBe('')
  })

  it('résolution : test, DD, score détaillé ; test incomplet brut', () => {
    expect(resolutionTestLabel(resolution())).toBe('TEST ARTISANAT · DD 12')
    expect(resolutionScoreLabel(resolution())).toBe('SCORE 14 (RAISON 8 + ARTISANAT 6)')
    expect(resolutionTestLabel(resolution({ test: 'Raison', detail: null }))).toBe('TEST RAISON')
    expect(resolutionScoreLabel(resolution({ detail: null }))).toBeNull()
  })

  it('trace : réponse, score/DD, issue calculée et issue forcée', () => {
    const step = {
      index: 0,
      kind: 'choice',
      choiceIndex: 0,
      node: { id: 'START', speaker: 'Grish', line: '', title: 'Ouverture' },
      resolution: resolution({ outcome: 0, forced: true }),
    } as ReplayedStep
    expect(traceSub(step)).toBe('RÉPONSE 1 · ARTISANAT 14/12 · RÉUSSITE → É. CRIT FORCÉ')
    expect(traceSub({ ...step, resolution: undefined, choiceIndex: 2 })).toBe('RÉPONSE 3')
    expect(traceSub({ ...step, kind: 'continue' })).toBe('CONTINUER')
  })
})
