/**
 * « Pourquoi ? » actif (story 20.21) : seules les générations qui ont écrit la réplique comptent, et
 * une réplique posée par une autre voie que l'emplacement (lot de la sélection, anciennes voies)
 * devient discutable sans recharger.
 */
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Node } from 'reactflow'
import * as llmUsageAPI from '../api/llmUsage'
import * as aiAPI from '../api/aiConversations'
import { useDiscussionStore } from '../store/discussionStore'
import { useGraphStore } from '../store/graphStore'
import { generatedKey } from '../store/writeSlot/model'
import { useWriteSlotStore } from '../store/writeSlotStore'
import { generatedNodeIds, UNKNOWN_NODE_REFRESH_MS, useDiscussionAvailabilityLoader } from './useDiscussionAvailability'

vi.mock('../api/llmUsage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/llmUsage')>()),
  getDialogueCosts: vi.fn(),
  postOptionKept: vi.fn(),
}))
vi.mock('../api/aiConversations', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/aiConversations')>()),
  listAIConversations: vi.fn().mockResolvedValue([]),
}))

const node = (id: string): Node => ({ id, type: 'dialogueNode', position: { x: 0, y: 0 }, data: { id, line: id, choices: [] } })

const entry = (node_id: string, extra: Record<string, unknown> = {}) => ({
  node_id,
  timestamp: '2026-12-17T11:00:00Z',
  model_name: 'gpt-6.2-sol',
  prompt_tokens: 1,
  completion_tokens: 1,
  cost_eur: 0,
  success: true,
  deleted: false,
  ...extra,
})

const costs = (breakdown: ReturnType<typeof entry>[]) => ({
  dialogue_id: 'forgeron',
  total_cost_eur: 0,
  node_count: breakdown.length,
  avg_cost_per_node_eur: 0,
  breakdown,
})

describe('useDiscussionAvailability (story 20.21)', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    useDiscussionStore.getState().reset()
    useWriteSlotStore.getState().reset()
    useGraphStore.setState({ documentId: 'forgeron.json', nodes: [node('START'), node('node-a')], edges: [] })
    vi.mocked(aiAPI.listAIConversations).mockResolvedValue([])
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it('une réécriture de sélection rattachée au nœud ne le rend pas discutable', () => {
    const ids = generatedNodeIds([
      entry('START'),
      entry('node-a', { node_generation: false }),
      entry('node-b', { success: false }),
      entry('node-c', { deleted: true }),
    ])
    expect([...ids]).toEqual(['START'])
  })

  it('une réplique posée hors emplacement relit l’historique : « Pourquoi ? » s’active sans recharger', async () => {
    vi.useFakeTimers()
    vi.mocked(llmUsageAPI.getDialogueCosts).mockResolvedValue(costs([entry('START')]) as never)
    renderHook(() => useDiscussionAvailabilityLoader(true))
    await act(async () => {
      await vi.runOnlyPendingTimersAsync()
    })
    expect(useDiscussionStore.getState().generated?.has('START')).toBe(true)
    expect(llmUsageAPI.getDialogueCosts).toHaveBeenCalledTimes(1)

    vi.mocked(llmUsageAPI.getDialogueCosts).mockResolvedValue(costs([entry('START'), entry('node-new')]) as never)
    act(() => {
      useGraphStore.setState({ nodes: [...useGraphStore.getState().nodes, node('node-new')] })
    })
    expect(llmUsageAPI.getDialogueCosts).toHaveBeenCalledTimes(1)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(UNKNOWN_NODE_REFRESH_MS)
    })
    expect(llmUsageAPI.getDialogueCosts).toHaveBeenCalledTimes(2)
    expect(useDiscussionStore.getState().generated?.has('node-new')).toBe(true)
  })

  it('option générée gardée sur une réplique écrite à la main : « Pourquoi ? » s’active sans recharger', async () => {
    vi.useFakeTimers()
    const unkept = entry('START', { node_generation: false })
    vi.mocked(llmUsageAPI.getDialogueCosts).mockResolvedValue(costs([unkept]) as never)
    vi.mocked(llmUsageAPI.postOptionKept).mockImplementation(async (_callId, body) => {
      vi.mocked(llmUsageAPI.getDialogueCosts).mockResolvedValue(costs([entry(body.node_id)]) as never)
      return { call_id: 'call-2', option_rank: body.option_rank, option_count: body.option_count }
    })
    const written = { title: '', line: 'À la main.', choices: [], instructions: '', costUsd: 0, durationMs: 0, callId: null, received: null }
    useGraphStore.setState({
      nodes: useGraphStore.getState().nodes.map((n) => ({ ...n, data: { ...n.data, status: 'accepted' } })),
    })
    useWriteSlotStore.setState({
      replies: {
        [generatedKey('forgeron.json', 'START')]: {
          dialogueId: 'forgeron.json',
          nodeId: 'START',
          source: { kind: 'opening', speaker: 'Forgeron' },
          options: [written, { ...written, line: 'Générée.', callId: 'call-2' }],
          shown: 1,
          folded: false,
        },
      },
    })
    renderHook(() => useDiscussionAvailabilityLoader(true))
    await act(async () => {
      await vi.runOnlyPendingTimersAsync()
    })
    expect(useDiscussionStore.getState().generated?.has('START')).toBe(false)

    await act(async () => {
      await useWriteSlotStore.getState().keepOption('START')
      await vi.advanceTimersByTimeAsync(UNKNOWN_NODE_REFRESH_MS)
    })
    expect(llmUsageAPI.postOptionKept).toHaveBeenCalledWith('call-2', expect.objectContaining({ option_rank: 2 }))
    expect(useDiscussionStore.getState().generated?.has('START')).toBe(true)
  })
})
