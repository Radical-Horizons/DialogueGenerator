/**
 * Revue en série (story 20.12 lot C) : file dérivée du job et des nœuds, suivante À VALIDER en
 * boucle, heure d'interruption.
 */
import { describe, expect, it } from 'vitest'
import type { SceneLotJob } from '../api/sceneLots'
import {
  clockOf,
  interruptionReason,
  LOT_LABELS,
  lotReviewQueue,
  nextPending,
  nodeStatusMap,
  parentsWithOpenSlots,
  type LotReviewRow,
} from './sceneLotModel'

const slot = (key: string, choice: number) => ({
  key,
  parent_node_id: 'START',
  choice_index: choice,
  outcome: null,
  outcome_rank: null,
  level: 0,
})

const ok = (key: string, id: string) => ({
  key,
  status: 'ok' as const,
  response: { node: { id }, suggested_connections: [], parent_node_id: 'START' },
  cost_usd: 0.01,
})

function job(overrides: Partial<SceneLotJob> = {}): SceneLotJob {
  return {
    job_id: 'lot-1',
    dialogue_id: 'forge',
    status: 'completed',
    current: 4,
    total: 4,
    detail: '',
    cancelled: false,
    created_at: '',
    slots: [slot('START|0|-', 0), slot('START|1|-', 1), slot('START|2|-', 2), slot('START|3|-', 3)],
    results: {
      'START|0|-': ok('START|0|-', 'a'),
      'START|1|-': { key: 'START|1|-', status: 'error', response: null, error: 'boom' },
      'START|2|-': ok('START|2|-', 'c'),
      'START|3|-': ok('START|3|-', 'd'),
    },
    prompt_tokens: 0,
    completion_tokens: 0,
    estimated_cost_eur: 0,
    spent_tokens: 0,
    spent_cost_eur: 0,
    ...overrides,
  }
}

describe('lotReviewQueue', () => {
  it("ordre du lot, seulement les résultats ok dont le nœud est dans la scène ; rejetés de la session gardés", () => {
    const nodes = nodeStatusMap([
      { id: 'a', data: { status: 'pending' } },
      { id: 'd', data: { status: 'accepted' } },
    ])
    const queue = lotReviewQueue(job(), nodes, new Set(['START|2|-']))
    expect(queue.map((row) => [row.slot.key, row.nodeId, row.status])).toEqual([
      ['START|0|-', 'a', 'pending'],
      ['START|2|-', 'c', 'rejected'],
      ['START|3|-', 'd', 'accepted'],
    ])
  })

  it('un nœud supprimé hors revue quitte la file ; sans job, file vide', () => {
    expect(lotReviewQueue(job(), nodeStatusMap([{ id: 'a', data: { status: 'pending' } }]), new Set())).toHaveLength(1)
    expect(lotReviewQueue(null, new Map(), new Set())).toEqual([])
  })
})

describe('nextPending', () => {
  const rows = (statuses: Array<'pending' | 'accepted' | 'rejected'>) =>
    statuses.map((status, i): LotReviewRow => ({ slot: slot(`k${i}`, i), nodeId: `n${i}`, status, result: ok(`k${i}`, `n${i}`) }))

  it('suivante en boucle, précédente, depuis le début', () => {
    const queue = rows(['pending', 'accepted', 'pending', 'rejected'])
    expect(nextPending(queue, 0, 1)).toBe(2)
    expect(nextPending(queue, 2, 1)).toBe(0)
    expect(nextPending(queue, 2, -1)).toBe(0)
    expect(nextPending(queue, 0, -1)).toBe(2)
    expect(nextPending(queue, -1, 1)).toBe(0)
    expect(nextPending(queue, -1, -1)).toBe(2)
  })

  it('aucune À VALIDER : -1 ; la courante seule revient en dernier', () => {
    expect(nextPending(rows(['accepted', 'rejected']), 0, 1)).toBe(-1)
    expect(nextPending(rows(['accepted', 'pending']), 1, 1)).toBe(1)
    expect(nextPending([], -1, 1)).toBe(-1)
  })
})

describe('heure d’interruption', () => {
  const at = new Date(2026, 11, 16, 11, 24).toISOString()

  it('auteur et redémarrage avec heure ; sans stopped_at, sans heure', () => {
    expect(clockOf(at)).toBe('11:24')
    expect(interruptionReason(job({ status: 'cancelled', stopped_at: at }))).toBe("Interrompu par l'auteur à 11:24.")
    expect(interruptionReason(job({ status: 'interrupted', stopped_at: at }))).toBe(
      'Interrompu par un redémarrage du serveur à 11:24.',
    )
    expect(interruptionReason(job({ status: 'cancelled' }))).toBe("Interrompu par l'auteur.")
    expect(interruptionReason(job({ status: 'interrupted', stopped_at: null }))).toBe(LOT_LABELS.byRestart(''))
    expect(clockOf('pas une date')).toBe('')
  })
})

describe('parentsWithOpenSlots', () => {
  const FULL = { testCriticalFailureNode: 'b', testFailureNode: 'b', testSuccessNode: 'b', testCriticalSuccessNode: 'b' }
  const parents = (choices: Record<string, unknown>[]) =>
    parentsWithOpenSlots([
      { id: 'a', choices },
      { id: 'b', choices: [] },
    ] as never)

  it.each<[string, Record<string, unknown>[], boolean]>([
    ['réponse sans suite', [{ text: 'x' }], true],
    ['réponse qui finit sans que l’auteur l’ait voulu', [{ text: 'x', targetNode: 'END' }], true],
    ['réponse vers une carte absente', [{ text: 'x', targetNode: 'partie' }], true],
    ['fin voulue', [{ text: 'x', targetNode: 'END', intendedEnd: true }], false],
    ['réponse reliée', [{ text: 'x', targetNode: 'b' }], false],
    ['test aux quatre issues reliées', [{ text: 'x', test: 'Force:12', ...FULL }], false],
    ['test dont une issue manque', [{ text: 'x', test: 'Force:12', ...FULL, testFailureNode: undefined }], true],
    ['test vide : la suite de la réponse compte', [{ text: 'x', test: ' ', targetNode: 'b' }], false],
    ['aucune réponse', [], false],
  ])('%s', (_name, choices, open) => {
    expect(parents(choices)).toEqual(open ? ['a'] : [])
  })
})
