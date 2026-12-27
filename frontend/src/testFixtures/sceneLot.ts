/** Scène à deux réponses sans suite, l'aperçu de leur lot et le lot terminé qui les écrit. */
import type { SceneLotJob, SceneLotPreviewResponse } from '../api/sceneLots'

export const SCENE = 'forge'
export const DOC = {
  schemaVersion: '1.1.0',
  nodes: [
    {
      id: 'START',
      speaker: 'Grish',
      line: 'Bonjour.',
      choices: [
        { choiceId: 'c-a', text: 'Réparez.', targetNode: 'END' },
        { choiceId: 'c-b', text: 'Partez.', targetNode: 'END' },
      ],
    },
  ],
}

export const SLOTS = [
  { key: 'START|0|-', parent_node_id: 'START', choice_index: 0, outcome: null, outcome_rank: null, level: 0, choice_key: 'c-a' },
  { key: 'START|1|-', parent_node_id: 'START', choice_index: 1, outcome: null, outcome_rank: null, level: 0, choice_key: 'c-b' },
]

const counts = (scope: 'choice' | 'node' | 'level' | 'scene', slot_count: number) => ({
  scope,
  slot_count,
  raw_count: slot_count,
  removed_empty: 0,
  removed_unreached: 0,
  removed_both: 0,
  removed_depth: 0,
})

export const PREVIEW: SceneLotPreviewResponse = {
  counts: counts('scene', 2),
  scopes: [counts('level', 0), counts('scene', 2)],
  slots: SLOTS,
  parents: [{ parent_node_id: 'START', slot_count: 2, prompt_tokens_per_slot: 1000, completion_tokens_per_slot: 200 }],
  prompt_tokens: 2000,
  completion_tokens: 400,
  estimated_cost_usd: 0.05,
  estimated_cost_eur: 0.046,
  model_id: 'gpt-test',
}

const response = (id: string, choiceIndex: number) => ({
  node: { id, speaker: 'Grish', line: `Réplique ${id}.`, choices: [{ choiceId: 'g0', text: 'Et ensuite ?' }] },
  suggested_connections: [{ from: 'START', to: id, via_choice_index: choiceIndex, connection_type: 'choice' }],
  parent_node_id: 'START',
})

export function job(overrides: Partial<SceneLotJob> = {}): SceneLotJob {
  return {
    job_id: 'lot-1',
    dialogue_id: SCENE,
    status: 'completed',
    current: 2,
    total: 2,
    detail: '',
    cancelled: false,
    created_at: '2026-12-16T10:00:00',
    slots: SLOTS,
    results: {
      'START|0|-': { key: 'START|0|-', status: 'ok', response: response('lot-a', 0), call_id: 'call-a', cost_usd: 0.01 },
      'START|1|-': { key: 'START|1|-', status: 'ok', response: response('lot-b', 1), call_id: 'call-b', cost_usd: 0.01 },
    },
    prompt_tokens: 2000,
    completion_tokens: 400,
    estimated_cost_eur: 0.046,
    spent_tokens: 11_830,
    spent_cost_eur: 0.0184,
    ...overrides,
  }
}
