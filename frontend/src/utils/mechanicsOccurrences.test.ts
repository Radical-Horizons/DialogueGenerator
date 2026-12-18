/**
 * Miroir du renommage d'une mécanique (story 20.19 lot B) : mêmes occurrences et même document
 * renommé que `services/mechanics_rename.py`, sur les attendus partagés
 * `tests/fixtures/mechanics_occurrences.json` (relus aussi par `tests/services/test_mechanics_rename.py`).
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  findMechanicOccurrences,
  presentMechanicValues,
  renameMechanicInDocument,
  type MechanicKind,
  type MechanicOccurrence,
} from './mechanicsOccurrences'

interface Case {
  kind: MechanicKind
  from: string
  to: string
  count: number
  occurrences: MechanicOccurrence[]
  renamed: Record<string, unknown>
}

const FIXTURE = JSON.parse(
  readFileSync(join(resolve(process.cwd(), '..', 'tests', 'fixtures'), 'mechanics_occurrences.json'), 'utf-8'),
) as { document: Record<string, unknown>; cases: Case[] }

describe('mechanicsOccurrences — attendus partagés avec le serveur', () => {
  it.each(FIXTURE.cases.map((c) => [`${c.kind}:${c.from}`, c] as const))('%s', (_name, testCase) => {
    expect(findMechanicOccurrences(FIXTURE.document, testCase.kind, testCase.from, testCase.to)).toEqual(
      testCase.occurrences,
    )
    const { document, count } = renameMechanicInDocument(FIXTURE.document, testCase.kind, testCase.from, testCase.to)
    expect(document).toEqual(testCase.renamed)
    expect(count).toBe(testCase.count)
  })

  it('ne modifie pas le document reçu', () => {
    const before = JSON.stringify(FIXTURE.document)
    renameMechanicInDocument(FIXTURE.document, 'flag', 'DETTE_REGLEE', 'CADRAN_EMPORTE')
    expect(JSON.stringify(FIXTURE.document)).toBe(before)
  })

  it('liste les valeurs présentes, une par forme repliée', () => {
    expect(presentMechanicValues(FIXTURE.document, 'trait')).toEqual(['Empatique', 'Loyale'])
    expect(presentMechanicValues(FIXTURE.document, 'skill')).toEqual(['Rhetorik', 'Rhétorique'])
    expect(presentMechanicValues(FIXTURE.document, 'flag')).toEqual(['CADRAN_EMPORTE', 'DETTE_REGLEE', 'PLAYER_KILLED_BOSS'])
  })
})
