/**
 * Discussion avec l'IA (story 20.21) : aperçu sans appel, création au premier envoi, verrou pendant
 * le tour, réouverture de la plus récente, codes d'erreur (404/403/409/429/502) lus sur `error.code`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Node } from 'reactflow'
import * as api from '../api/aiConversations'
import type { AIConversation, AIConversationPreview, AIConversationSummary } from '../api/aiConversations'
import * as costsAPI from '../api/costs'
import { useGraphStore } from './graphStore'
import { DISCUSSION_ESTIMATE_DELAY_MS, useDiscussionStore } from './discussionStore'
import { useDrawerStore } from './drawerStore'

vi.mock('../api/aiConversations', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/aiConversations')>()
  return {
    ...actual,
    previewAIConversation: vi.fn(),
    listAIConversations: vi.fn(),
    getAIConversation: vi.fn(),
    createAIConversation: vi.fn(),
    postAIConversationMessage: vi.fn(),
    estimateAIConversationTurn: vi.fn(),
  }
})
vi.mock('../api/costs', () => ({ getBudget: vi.fn() }))

const generation = {
  output_text: '{"title":"Garde","node":{"line":"Halte !"}}',
  output_line: 'Halte !',
  reasoning_summary: null,
  model_name: 'gpt-6.2-sol',
  generated_at: '2026-12-17T11:02:00Z',
  request_id: 'r1',
  call_id: 'c1',
  option_rank: null,
  option_count: null,
}

const estimate = {
  model_name: 'gpt-6.2-sol',
  prompt_tokens: 12000,
  completion_tokens: 1000,
  estimated_cost_usd: 0.03,
  estimated_cost_eur: 0.0276,
}

const preview: AIConversationPreview = { generation, estimate, max_messages: 40 }

const conversation = (overrides: Partial<AIConversation> = {}): AIConversation => ({
  id: 'conv-1',
  subject: { kind: 'dialogue_node', dialogue_id: 'forgeron', node_id: 'START' },
  title: 'Garde',
  model_name: 'gpt-6.2-sol',
  generation,
  messages: [],
  created_at: '2026-12-17T11:30:00Z',
  updated_at: '2026-12-17T11:30:00Z',
  max_messages: 40,
  ...overrides,
})

const message = (position: number, role: 'user' | 'assistant', content: string) => ({
  id: `m${position}`,
  position,
  role,
  content,
  reasoning_summary: null,
  llm_call_id: role === 'assistant' ? 'call' : null,
  model_name: role === 'assistant' ? 'gpt-6.2-sol' : null,
  cost_usd: role === 'assistant' ? 0.03 : null,
  created_at: '2026-12-17T11:31:00Z',
})

const httpError = (status: number, code?: string, messageText?: string) =>
  Object.assign(new Error(`HTTP ${status}`), {
    response: { status, data: code ? { error: { code, message: messageText ?? code } } : {} },
  })

function openScene(documentId = 'forgeron.json') {
  const node: Node = {
    id: 'START',
    type: 'dialogueNode',
    position: { x: 0, y: 0 },
    data: { id: 'START', speaker: 'Grish', line: 'Halte là !', choices: [] },
  }
  useGraphStore.setState({
    documentId,
    document: { title: 'Forgeron', nodes: [{ id: 'START', line: 'Halte là !' }] } as never,
    nodes: [node],
    edges: [],
  })
}

const store = () => useDiscussionStore.getState()

describe('discussionStore (story 20.21)', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    useDiscussionStore.getState().reset()
    useDrawerStore.getState().setAllowed('discussion', true)
    openScene()
    vi.mocked(api.previewAIConversation).mockResolvedValue(preview)
    vi.mocked(api.listAIConversations).mockResolvedValue([])
    vi.mocked(api.estimateAIConversationTurn).mockResolvedValue(estimate)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it('ouvre sur l’aperçu, sans créer de conversation ni appeler le modèle', async () => {
    await store().open('START', 'writer')
    expect(api.previewAIConversation).toHaveBeenCalledWith(
      { kind: 'dialogue_node', dialogue_id: 'forgeron', node_id: 'START' },
      '',
    )
    expect(api.createAIConversation).not.toHaveBeenCalled()
    expect(api.postAIConversationMessage).not.toHaveBeenCalled()
    expect(store().preview?.generation.output_line).toBe('Halte !')
    expect(store().estimate).toEqual(estimate)
  })

  it('invité ou lecteur : verrou seul, aucun appel', async () => {
    await store().open('START', 'guest')
    expect(store().lock).toBe('guest')
    await store().open('START', 'reader')
    expect(store().lock).toBe('reader')
    expect(api.previewAIConversation).not.toHaveBeenCalled()
    expect(api.getAIConversation).not.toHaveBeenCalled()
  })

  it('crée la conversation au premier envoi, puis pose la question ; verrou pendant le tour', async () => {
    await store().open('START', 'writer')
    vi.mocked(api.createAIConversation).mockResolvedValue(conversation())
    let answer: (value: Awaited<ReturnType<typeof api.postAIConversationMessage>>) => void = () => {}
    vi.mocked(api.postAIConversationMessage).mockReturnValue(new Promise((resolve) => (answer = resolve)))

    store().setDraft('Pourquoi « Halte » ?')
    const sending = store().send()
    await vi.waitFor(() => expect(api.postAIConversationMessage).toHaveBeenCalledWith('conv-1', 'Pourquoi « Halte » ?'))
    expect(store().sending).toBe(true)
    expect(store().pendingQuestion).toBe('Pourquoi « Halte » ?')
    expect(store().draft).toBe('')

    // Une seule question à la fois.
    store().setDraft('Et la suite ?')
    await store().send()
    expect(api.postAIConversationMessage).toHaveBeenCalledTimes(1)

    answer({ user_message: message(0, 'user', 'Pourquoi « Halte » ?'), assistant_message: message(1, 'assistant', 'Parce que.') })
    await sending
    expect(api.createAIConversation).toHaveBeenCalledTimes(1)
    expect(store().sending).toBe(false)
    expect(store().conversation?.messages.map((m) => m.content)).toEqual(['Pourquoi « Halte » ?', 'Parce que.'])
    expect(store().discussions.START).toHaveLength(1)
    expect(api.estimateAIConversationTurn).toHaveBeenCalledWith('conv-1', 'Et la suite ?')
  })

  it('réouverture : la discussion la plus récente de la réplique, avec ses messages', async () => {
    const summaries: AIConversationSummary[] = [
      { id: 'old', subject: conversation().subject, title: 'Garde', model_name: 'gpt-6.2-sol', message_count: 2, created_at: '2026-12-16T10:00:00Z', updated_at: '2026-12-16T10:00:00Z' },
      { id: 'new', subject: conversation().subject, title: 'Garde', model_name: 'gpt-6.2-sol', message_count: 2, created_at: '2026-12-17T10:00:00Z', updated_at: '2026-12-17T10:00:00Z' },
    ]
    vi.mocked(api.listAIConversations).mockResolvedValue(summaries)
    vi.mocked(api.getAIConversation).mockResolvedValue(
      conversation({ id: 'new', messages: [message(0, 'user', 'Q'), message(1, 'assistant', 'R')] }),
    )
    await store().loadDiscussions()
    expect(api.listAIConversations).toHaveBeenCalledWith('forgeron')
    expect(store().discussions.START.map((s) => s.id)).toEqual(['new', 'old'])

    await store().open('START', 'writer')
    expect(api.getAIConversation).toHaveBeenCalledWith('new')
    expect(api.previewAIConversation).not.toHaveBeenCalled()
    expect(store().conversation?.messages).toHaveLength(2)

    await store().newDiscussion()
    expect(store().conversation).toBeNull()
    expect(store().preview).not.toBeNull()
  })

  it('404 generation_trace_not_found : message du serveur, réplique perdue pour la session', async () => {
    vi.mocked(api.previewAIConversation).mockRejectedValue(
      httpError(404, 'generation_trace_not_found', 'Aucune trace pour cette réplique.'),
    )
    await store().open('START', 'writer')
    expect(store().previewState).toBe('error')
    expect(store().previewError).toBe('Aucune trace pour cette réplique.')
    expect(store().lost.has('START')).toBe(true)
  })

  it('403 dialogue_access_denied : verrou lecteur, jamais l’erreur brute', async () => {
    vi.mocked(api.previewAIConversation).mockRejectedValue(httpError(403, 'dialogue_access_denied'))
    await store().open('START', 'writer')
    expect(store().lock).toBe('reader')
    expect(store().previewError).toBeNull()
  })

  it('409 conversation_full : pleine, la question reste dans le champ', async () => {
    vi.mocked(api.getAIConversation).mockResolvedValue(conversation())
    useDiscussionStore.setState({ discussions: { START: [{ ...conversation(), message_count: 0 }] } })
    await store().open('START', 'writer')
    vi.mocked(api.postAIConversationMessage).mockRejectedValue(httpError(409, 'conversation_full'))
    store().setDraft('Encore ?')
    await store().send()
    expect(store().full).toBe(true)
    expect(store().draft).toBe('Encore ?')
    expect(store().sending).toBe(false)
  })

  it('429 : budget atteint, plafond lu, question gardée', async () => {
    await store().open('START', 'writer')
    vi.mocked(api.createAIConversation).mockRejectedValue(httpError(429, 'QUOTA_EXCEEDED'))
    vi.mocked(costsAPI.getBudget).mockResolvedValue({ quota: 20, amount: 20, percentage: 100, remaining: 0 } as never)
    store().setDraft('Pourquoi ?')
    await store().send()
    expect(store().budgetBlocked).toBe(true)
    expect(store().budgetQuota).toBe(20)
    expect(store().draft).toBe('Pourquoi ?')
  })

  it('502 ou réseau : échec du modèle, question remise dans le champ', async () => {
    await store().open('START', 'writer')
    vi.mocked(api.createAIConversation).mockResolvedValue(conversation())
    vi.mocked(api.postAIConversationMessage).mockRejectedValue(
      httpError(502, 'llm_error', 'Le service du modèle est saturé ou son quota est atteint.'),
    )
    store().setDraft('Pourquoi ?')
    await store().send()
    expect(store().turnError).toBe('Le service du modèle est saturé ou son quota est atteint.')
    expect(store().draft).toBe('Pourquoi ?')
    // La conversation créée reste : réessayer ne la recrée pas.
    vi.mocked(api.postAIConversationMessage).mockRejectedValue(new Error('Network Error'))
    await store().send()
    expect(api.createAIConversation).toHaveBeenCalledTimes(1)
    expect(store().turnError).toMatch(/^Connexion perdue.*a pu être facturée/)
  })

  it('429 sans `QUOTA_EXCEEDED` (limite de débit) : échec réessayable, jamais un budget atteint', async () => {
    await store().open('START', 'writer')
    vi.mocked(api.createAIConversation).mockRejectedValue(
      httpError(429, 'RATE_LIMIT_EXCEEDED', 'Trop de demandes.'),
    )
    store().setDraft('Pourquoi ?')
    await store().send()
    expect(store().budgetBlocked).toBe(false)
    expect(store().turnError).toBe('Trop de demandes.')
    expect(store().draft).toBe('Pourquoi ?')
  })

  it('fermer puis rouvrir pendant le tour : champ toujours verrouillé, la réponse arrive dans le tiroir rouvert', async () => {
    vi.mocked(api.createAIConversation).mockResolvedValue(conversation())
    vi.mocked(api.getAIConversation).mockResolvedValue(conversation())
    await store().open('START', 'writer')
    let answer!: (value: Awaited<ReturnType<typeof api.postAIConversationMessage>>) => void
    vi.mocked(api.postAIConversationMessage).mockImplementation(
      () => new Promise((resolve) => {
        answer = resolve
      }),
    )
    store().setDraft('Pourquoi ?')
    const turn = store().send()
    useDrawerStore.getState().closeDrawer()
    expect(store().sending).toBe(false)
    await store().open('START', 'writer')
    expect(store().sending).toBe(true)
    expect(store().pendingQuestion).toBe('Pourquoi ?')
    store().setDraft('Et encore ?')
    await store().send()
    expect(api.postAIConversationMessage).toHaveBeenCalledTimes(1)
    answer({ user_message: message(0, 'user', 'Pourquoi ?'), assistant_message: message(1, 'assistant', 'Parce que.') } as never)
    await turn
    expect(store().sending).toBe(false)
    expect(store().conversation?.messages.map((m) => m.content)).toEqual(['Pourquoi ?', 'Parce que.'])
  })

  it('estimation relancée 400 ms après la frappe', async () => {
    await store().open('START', 'writer')
    vi.mocked(api.previewAIConversation).mockClear()
    vi.useFakeTimers()
    store().setDraft('Pour')
    store().setDraft('Pourquoi ?')
    vi.advanceTimersByTime(DISCUSSION_ESTIMATE_DELAY_MS - 1)
    expect(api.previewAIConversation).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(api.previewAIConversation).toHaveBeenCalledTimes(1)
    expect(vi.mocked(api.previewAIConversation).mock.calls[0][1]).toBe('Pourquoi ?')
  })

  it('un autre dialogue vide tout', async () => {
    await store().open('START', 'writer')
    useDiscussionStore.setState({ generated: new Set(['START']) })
    openScene('autre.json')
    expect(useDrawerStore.getState().open).toBeNull()
    expect(store().preview).toBeNull()
    expect(store().generated).toBeNull()
    expect(store().dialogueId).toBe('autre')
  })
})
