/**
 * Client factice du lot de scène (story 20.12) : routes `…/graph/scene-lots` simulées dans la
 * page, aucun appel LLM. Le lot démarre en cours, le premier suivi rend un résultat, le suivant
 * termine le lot ; l'accusé de pose (`applied`) est noté comme le ferait le serveur.
 */
import type { Page, Route } from '@playwright/test'

import { singleNodeResult, type JobEvent } from './writeSlotJob'

export const SCENE_LOTS_PATH = '/api/v1/unity-dialogues/graph/scene-lots'

export interface SceneLotSlotSpec {
  parent: string
  choiceIndex: number
  choiceKey: string
  /** Nœud que le lot rend pour cet emplacement. */
  node: { id: string; speaker?: string; line: string; choices?: unknown[] }
}

export interface SceneLotMock {
  /** Corps reçus par `POST …/scene-lots`. */
  launches: Array<Record<string, unknown>>
  /** Clés notées par `POST …/applied`. */
  applied: string[]
}

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

export async function mockSceneLots(page: Page, specs: SceneLotSlotSpec[]): Promise<SceneLotMock> {
  const slots = specs.map((spec) => ({
    key: `${spec.parent}|${spec.choiceIndex}|-`,
    parent_node_id: spec.parent,
    choice_index: spec.choiceIndex,
    outcome: null,
    outcome_rank: null,
    level: 0,
    choice_key: spec.choiceKey,
  }))
  const result = (index: number) => ({
    key: slots[index].key,
    status: 'ok',
    response: singleNodeResult(specs[index].parent, specs[index].node, { choiceIndex: specs[index].choiceIndex }) as JobEvent,
    call_id: `call-e2e-${index}`,
    cost_usd: 0.01,
    finished_at: new Date().toISOString(),
    applied: false,
  })
  const mock: SceneLotMock = { launches: [], applied: [] }
  let job: Record<string, unknown> | null = null
  let polls = 0

  const snapshot = () => {
    if (!job) return null
    const results = job.results as Record<string, Record<string, unknown>>
    for (const key of mock.applied) if (results[key]) results[key].applied = true
    return job
  }

  await page.route(`**${SCENE_LOTS_PATH}/preview`, (route) =>
    json(route, 200, {
      counts: { scope: 'scene', slot_count: slots.length, raw_count: slots.length, removed_empty: 0, removed_unreached: 0, removed_both: 0, removed_depth: 0 },
      scopes: [
        { scope: 'scene', slot_count: slots.length, raw_count: slots.length, removed_empty: 0, removed_unreached: 0, removed_both: 0, removed_depth: 0 },
      ],
      slots,
      parents: [{ parent_node_id: specs[0].parent, slot_count: slots.length, prompt_tokens_per_slot: 1000, completion_tokens_per_slot: 200 }],
      prompt_tokens: 1000 * slots.length,
      completion_tokens: 200 * slots.length,
      estimated_cost_usd: 0.03,
      estimated_cost_eur: 0.028,
      model_id: 'gpt-e2e',
    }),
  )

  await page.route(`**${SCENE_LOTS_PATH}/*/applied`, async (route) => {
    const body = (route.request().postDataJSON() ?? {}) as { keys?: string[] }
    mock.applied.push(...(body.keys ?? []))
    return json(route, 200, snapshot())
  })

  await page.route(`**${SCENE_LOTS_PATH}/*`, async (route) => {
    const method = route.request().method()
    if (method !== 'GET' || !job || route.request().url().includes('/preview')) return route.fallback()
    polls += 1
    const results = job.results as Record<string, unknown>
    if (polls === 1) {
      results[slots[0].key] = result(0)
      job.current = 1
    } else {
      slots.forEach((slot, index) => {
        if (!results[slot.key]) results[slot.key] = result(index)
      })
      Object.assign(job, { status: 'completed', current: slots.length, detail: '', stopped_at: new Date().toISOString() })
    }
    return json(route, 200, snapshot())
  })

  await page.route(`**${SCENE_LOTS_PATH}?**`, (route) => json(route, 200, { job: snapshot() }))

  await page.route(`**${SCENE_LOTS_PATH}`, (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>
    mock.launches.push(body)
    job = {
      job_id: 'lot-e2e',
      dialogue_id: body.dialogue_id,
      status: 'running',
      current: 0,
      total: slots.length,
      detail: slots[0].key,
      cancelled: false,
      created_at: new Date().toISOString(),
      stopped_at: null,
      slots,
      results: {},
      prompt_tokens: 1000 * slots.length,
      completion_tokens: 200 * slots.length,
      estimated_cost_eur: 0.028,
      spent_tokens: 0,
      spent_cost_eur: 0,
      model_id: 'gpt-e2e',
    }
    return json(route, 202, job)
  })

  return mock
}
