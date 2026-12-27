/** Marque « DANS LE LOT » de la suite lue : elle suit la réponse, pas son rang, sans rendu à la frappe. */
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { SceneLotJob } from '../../../api/sceneLots'
import { useGraphStore } from '../../../store/graphStore'
import { useSceneLotStore } from '../../../store/sceneLotStore'
import { LOT_LABELS } from '../../../utils/sceneLotModel'
import { useLotSlotMark } from './useSceneLot'

const JOB = {
  job_id: 'lot-1',
  dialogue_id: 'forge',
  status: 'running',
  current: 0,
  total: 1,
  detail: '',
  cancelled: false,
  created_at: '',
  slots: [{ key: 'START|0|-', parent_node_id: 'START', choice_key: 'c1', choice_index: 0, outcome: null, outcome_rank: null, level: 0 }],
  results: {},
  prompt_tokens: 0,
  completion_tokens: 0,
  estimated_cost_eur: 0,
  spent_tokens: 0,
  spent_cost_eur: 0,
} as SceneLotJob

const setChoices = (...choices: Array<{ choiceId: string; text: string }>) =>
  useGraphStore.setState({
    documentId: 'forge',
    nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { id: 'START', choices } }],
  })

beforeEach(() => {
  setChoices({ choiceId: 'c1', text: 'Oui.' })
  useSceneLotStore.setState({ dialogueId: 'forge', job: JOB, marksVisible: true })
})
afterEach(() => {
  useSceneLotStore.getState().reset()
  useGraphStore.getState().resetGraph()
})

describe('useLotSlotMark', () => {
  it('une réponse insérée avant : la marque passe à son nouveau rang', () => {
    const first = renderHook(() => useLotSlotMark('START|0|-'))
    const second = renderHook(() => useLotSlotMark('START|1|-'))
    expect(first.result.current).toBe(LOT_LABELS.slotInLot)
    expect(second.result.current).toBeNull()

    act(() => setChoices({ choiceId: 'c0', text: '' }, { choiceId: 'c1', text: 'Oui.' }))

    expect(first.result.current).toBeNull()
    expect(second.result.current).toBe(LOT_LABELS.slotInLot)
  })

  it('une frappe ne redessine pas, l’emplacement en cours si', () => {
    let renders = 0
    const { result } = renderHook(() => {
      renders += 1
      return useLotSlotMark('START|0|-')
    })
    const before = renders

    act(() => setChoices({ choiceId: 'c1', text: 'Oui, bien sûr.' }))
    expect(renders).toBe(before)

    act(() => useSceneLotStore.setState({ job: { ...JOB, detail: 'START|0|-' } }))
    expect(result.current).toBe(LOT_LABELS.markNow)
  })
})
