import { describe, expect, it } from 'vitest'
import { isQuietMerge, mergeNotice, sceneMergeNotice } from './mergeNotice'
import type { MergeReport } from './sceneMerge'

const report = (extra: Partial<MergeReport> = {}): MergeReport => ({
  collided: [],
  collidedHeader: [],
  restored: [],
  ...extra,
})

describe('annonce d’une fusion', () => {
  it('sans collision : les deux versions sont réunies, rien à relire', () => {
    expect(sceneMergeNotice(report())).toBe('SCÈNE MODIFIÉE AILLEURS\nLES DEUX VERSIONS SONT RÉUNIES')
    expect(mergeNotice(report(), 'Atelier')).toBe(
      '« Atelier » avait été modifiée ailleurs : les deux versions sont réunies.',
    )
    expect(isQuietMerge(report())).toBe(true)
  })

  it('avec collision : combien de répliques, quoi d’autre, et où est l’autre texte', () => {
    const collision = report({ collided: ['A', 'B'], collidedHeader: ['title', 'flags'] })
    expect(sceneMergeNotice(collision)).toBe(
      'SCÈNE MODIFIÉE AILLEURS\nÉCRIT DES DEUX CÔTÉS : 2 RÉPLIQUES, TITRE, FLAGS\nVOTRE TEXTE RESTE · L’AUTRE EST DANS VERSIONS',
    )
    expect(mergeNotice(report({ collided: ['A'] }), 'Atelier')).toBe(
      '« Atelier » avait été modifiée ailleurs : les deux versions sont réunies. Écrit des deux côtés : 1 réplique. Votre texte reste, l’autre est dans Versions.',
    )
    expect(isQuietMerge(collision)).toBe(false)
  })

  it('une suppression que la fusion n’a pas suivie se dit', () => {
    const restored = report({ restored: ['A'] })
    expect(sceneMergeNotice(restored)).toBe(
      'SCÈNE MODIFIÉE AILLEURS\nLES DEUX VERSIONS SONT RÉUNIES\nSUPPRESSION IGNORÉE : LE TEXTE ÉTAIT RÉÉCRIT',
    )
    expect(isQuietMerge(restored)).toBe(false)
  })
})
