/**
 * « Demander » (story 20.22) : aucun appel au modèle avant l'envoi, aperçu relu après la frappe,
 * conversation créée au premier envoi, erreurs du tour, invité sans appel.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../api/aiConversations'
import type { AIConversation, AIConversationGeneration } from '../api/aiConversations'
import { ASK_ESTIMATE_DELAY_MS, askSubject, useAskStore } from './askStore'
import { useDrawerStore } from './drawerStore'

vi.mock('../api/aiConversations', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/aiConversations')>()),
  previewAIConversation: vi.fn(),
  createAIConversation: vi.fn(),
  postAIConversationMessage: vi.fn(),
  estimateAIConversationTurn: vi.fn(),
}))
vi.mock('../api/costs', () => ({ getBudget: vi.fn().mockResolvedValue({ quota: 5 }) }))

const source = {
  key: '1',
  kind: 'fiche' as const,
  name: 'Forgeronne',
  category: 'personnages',
  category_label: 'Personnages',
  entry_id: 'f1',
  guide_id: null,
  section_id: null,
}

const generation: AIConversationGeneration = {
  output_text: null,
  output_line: null,
  reasoning_summary: null,
  model_name: 'gpt-6-luna',
  generated_at: null,
  request_id: null,
  call_id: null,
  option_rank: null,
  option_count: null,
  sources: [source],
}
const estimate = { model_name: 'gpt-6-luna', prompt_tokens: 3000, completion_tokens: 500, estimated_cost_usd: 0.002, estimated_cost_eur: 0.0018 }

const conversation = (): AIConversation => ({
  id: 'conv',
  subject: { kind: 'gdd_query', question: 'Qui est la Forgeronne ?' },
  title: 'Qui est la Forgeronne ?',
  model_name: 'gpt-6-luna',
  generation,
  messages: [],
  created_at: '2026-12-17T11:30:00Z',
  updated_at: '2026-12-17T11:30:00Z',
  max_messages: 40,
})

const message = (position: number, role: 'user' | 'assistant', content: string) => ({
  id: `m${position}`,
  position,
  role,
  content,
  reasoning_summary: null,
  llm_call_id: null,
  model_name: role === 'assistant' ? 'gpt-6-luna' : null,
  cost_usd: role === 'assistant' ? 0.001 : null,
  created_at: '2026-12-17T11:31:00Z',
  sources: role === 'assistant' ? [source] : [],
})

const axiosError = (status: number, code?: string) =>
  Object.assign(new Error('http'), { isAxiosError: true, response: { status, data: code ? { error: { code, message: 'x' } } : {} } })

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('askStore (story 20.22)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useDrawerStore.getState().setAllowed('ask', true)
    useDrawerStore.getState().closeDrawer()
    vi.mocked(api.previewAIConversation).mockResolvedValue({ generation, estimate, max_messages: 40 })
    vi.mocked(api.estimateAIConversationTurn).mockResolvedValue(estimate)
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('ouvrir : question préremplie, aperçu du sujet, aucune conversation ni message', async () => {
    useAskStore.getState().open({ mode: 'gdd', text: 'Qui est la Forgeronne ?', screen: 'accueil' }, 'writer')
    expect(useAskStore.getState()).toMatchObject({ draft: 'Qui est la Forgeronne ?', mode: 'gdd' })
    expect(useDrawerStore.getState().open).toEqual({ kind: 'ask' })
    await flush()
    expect(api.previewAIConversation).toHaveBeenCalledWith({ kind: 'gdd_query', question: 'Qui est la Forgeronne ?' }, 'Qui est la Forgeronne ?')
    expect(api.createAIConversation).not.toHaveBeenCalled()
    expect(api.postAIConversationMessage).not.toHaveBeenCalled()
    expect(useAskStore.getState()).toMatchObject({ previewState: 'ready', estimate })
    expect(useAskStore.getState().preview?.generation.sources).toEqual([source])
  })

  it('aide : le sujet porte l’écran et ses raccourcis', () => {
    const subject = askSubject('ui', '  Comment lancer un lot ?  ', 'scene.script')
    expect(subject).toMatchObject({ kind: 'ui_help', question: 'Comment lancer un lot ?', screen: 'scene.script' })
    expect(subject?.kind === 'ui_help' && subject.shortcuts.length).toBeGreaterThan(0)
    expect(askSubject('gdd', '   ', 'accueil')).toBeNull()
  })

  it('frappe : l’aperçu n’est relu qu’une fois, 400 ms après la dernière touche', async () => {
    useAskStore.getState().open({ mode: 'gdd', text: 'Qui', screen: 'accueil' }, 'writer')
    await flush()
    vi.mocked(api.previewAIConversation).mockClear()
    vi.useFakeTimers()
    useAskStore.getState().setDraft('Qui est')
    useAskStore.getState().setDraft('Qui est la')
    vi.advanceTimersByTime(ASK_ESTIMATE_DELAY_MS - 1)
    expect(api.previewAIConversation).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(api.previewAIConversation).toHaveBeenCalledTimes(1)
    expect(vi.mocked(api.previewAIConversation).mock.calls[0]![1]).toBe('Qui est la')
  })

  it('envoi : conversation créée au premier envoi, puis la question ; la réponse se pose', async () => {
    vi.mocked(api.createAIConversation).mockResolvedValue(conversation())
    vi.mocked(api.postAIConversationMessage).mockResolvedValue({
      user_message: message(0, 'user', 'Qui est la Forgeronne ?'),
      assistant_message: message(1, 'assistant', 'Une artisane [1].'),
    } as never)
    useAskStore.getState().open({ mode: 'gdd', text: 'Qui est la Forgeronne ?', screen: 'accueil' }, 'writer')
    await flush()
    await useAskStore.getState().send()
    expect(api.createAIConversation).toHaveBeenCalledWith({ kind: 'gdd_query', question: 'Qui est la Forgeronne ?' })
    expect(api.postAIConversationMessage).toHaveBeenCalledWith('conv', 'Qui est la Forgeronne ?')
    const state = useAskStore.getState()
    expect(state.conversation?.messages.map((m) => m.role)).toEqual(['user', 'assistant'])
    expect(state).toMatchObject({ sending: false, pendingQuestion: null, draft: '' })
  })

  it('envoi refusé tant que l’aperçu n’est pas prêt', async () => {
    vi.mocked(api.previewAIConversation).mockReturnValue(new Promise(() => {}))
    useAskStore.getState().open({ mode: 'gdd', text: 'Qui ?', screen: 'accueil' }, 'writer')
    await useAskStore.getState().send()
    expect(api.createAIConversation).not.toHaveBeenCalled()
  })

  it('question retouchée : l’envoi attend l’aperçu de la nouvelle question (coût affiché avant l’envoi)', async () => {
    vi.mocked(api.createAIConversation).mockResolvedValue(conversation())
    vi.mocked(api.postAIConversationMessage).mockResolvedValue({
      user_message: message(0, 'user', 'Qui est le Cartographe ?'),
      assistant_message: message(1, 'assistant', 'Un savant [1].'),
    } as never)
    useAskStore.getState().open({ mode: 'gdd', text: 'Qui est la Forgeronne ?', screen: 'accueil' }, 'writer')
    await flush()
    expect(useAskStore.getState().previewState).toBe('ready')
    vi.useFakeTimers()
    useAskStore.getState().setDraft('Qui est le Cartographe ?')
    expect(useAskStore.getState().previewState).toBe('loading')
    await useAskStore.getState().send()
    expect(api.createAIConversation).not.toHaveBeenCalled()
    vi.advanceTimersByTime(ASK_ESTIMATE_DELAY_MS)
    vi.useRealTimers()
    await flush()
    expect(vi.mocked(api.previewAIConversation).mock.lastCall![1]).toBe('Qui est le Cartographe ?')
    expect(useAskStore.getState().previewState).toBe('ready')
    await useAskStore.getState().send()
    expect(api.createAIConversation).toHaveBeenCalledWith({ kind: 'gdd_query', question: 'Qui est le Cartographe ?' })
  })

  it('invité : tiroir verrouillé, aucun appel', async () => {
    useAskStore.getState().open({ mode: 'ui', text: 'Comment ?', screen: 'accueil' }, 'guest')
    await flush()
    await useAskStore.getState().send()
    expect(useAskStore.getState().lock).toBe('guest')
    expect(api.previewAIConversation).not.toHaveBeenCalled()
    expect(api.createAIConversation).not.toHaveBeenCalled()
  })

  it('aperçu en 403 : lecture seule', async () => {
    vi.mocked(api.previewAIConversation).mockRejectedValue(axiosError(403))
    useAskStore.getState().open({ mode: 'gdd', text: 'Qui ?', screen: 'accueil' }, 'writer')
    await flush()
    expect(useAskStore.getState().lock).toBe('reader')
  })

  it('échec du modèle : question remise dans le champ, erreur à réessayer', async () => {
    vi.mocked(api.createAIConversation).mockResolvedValue(conversation())
    vi.mocked(api.postAIConversationMessage).mockRejectedValue(axiosError(502))
    useAskStore.getState().open({ mode: 'gdd', text: 'Qui ?', screen: 'accueil' }, 'writer')
    await flush()
    await useAskStore.getState().send()
    expect(useAskStore.getState()).toMatchObject({ turnError: 'La réponse a échoué.', draft: 'Qui ?', sending: false })
    expect(useAskStore.getState().conversation?.id).toBe('conv')
  })

  it('budget atteint (429 QUOTA_EXCEEDED) : envoi bloqué, quota lu', async () => {
    vi.mocked(api.createAIConversation).mockResolvedValue(conversation())
    vi.mocked(api.postAIConversationMessage).mockRejectedValue(axiosError(429, 'QUOTA_EXCEEDED'))
    useAskStore.getState().open({ mode: 'gdd', text: 'Qui ?', screen: 'accueil' }, 'writer')
    await flush()
    await useAskStore.getState().send()
    expect(useAskStore.getState()).toMatchObject({ budgetBlocked: true, draft: 'Qui ?' })
  })

  it('conversation pleine (409) : plus de tour', async () => {
    vi.mocked(api.createAIConversation).mockResolvedValue(conversation())
    vi.mocked(api.postAIConversationMessage).mockRejectedValue(axiosError(409, 'conversation_full'))
    useAskStore.getState().open({ mode: 'gdd', text: 'Qui ?', screen: 'accueil' }, 'writer')
    await flush()
    await useAskStore.getState().send()
    expect(useAskStore.getState().full).toBe(true)
  })

  it('fermer pendant un tour : la réponse se pose, rouvrir retrouve la question', async () => {
    let answer: (value: unknown) => void = () => {}
    vi.mocked(api.createAIConversation).mockResolvedValue(conversation())
    vi.mocked(api.postAIConversationMessage).mockReturnValue(new Promise((resolve) => (answer = resolve)) as never)
    useAskStore.getState().open({ mode: 'gdd', text: 'Qui ?', screen: 'accueil' }, 'writer')
    await flush()
    const sent = useAskStore.getState().send()
    await flush()
    useDrawerStore.getState().closeDrawer()
    expect(useAskStore.getState().sending).toBe(true)
    useAskStore.getState().open({ mode: 'ui', text: 'Autre', screen: 'accueil' }, 'writer')
    expect(useAskStore.getState()).toMatchObject({ mode: 'gdd', pendingQuestion: 'Qui ?' })
    expect(useDrawerStore.getState().open).toEqual({ kind: 'ask' })
    answer({ user_message: message(0, 'user', 'Qui ?'), assistant_message: message(1, 'assistant', 'Elle.') })
    await sent
    expect(useAskStore.getState().conversation?.messages).toHaveLength(2)
  })

  it('tiroir fermé : la question est oubliée ; tiroir impossible (téléphone) : rien ne s’ouvre', () => {
    useAskStore.getState().open({ mode: 'ui', text: 'Comment ?', screen: 'accueil' }, 'writer')
    useDrawerStore.getState().setAllowed('ask', false)
    expect(useAskStore.getState()).toMatchObject({ draft: '', previewState: 'idle' })
    vi.mocked(api.previewAIConversation).mockClear()
    useAskStore.getState().open({ mode: 'ui', text: 'Comment ?', screen: 'accueil' }, 'writer')
    expect(useAskStore.getState().draft).toBe('')
    expect(api.previewAIConversation).not.toHaveBeenCalled()
  })
})
