/**
 * Relire la scène (story 20.14 lot B) : store des notes, estimation, ignorées, notes périmées.
 */
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Node } from 'reactflow'
import * as sceneReviewAPI from '../api/sceneReview'
import type { SceneReviewNote } from '../api/sceneReview'
import { useGraphStore } from './graphStore'
import {
  SCENE_REVIEW_ESTIMATE_DELAY_MS,
  highlightsOf,
  useReviewHighlights,
  useSceneReviewStore,
  useVisibleReviewNotes,
  visibleReviewNotes,
} from './sceneReviewStore'
import { useEditJournalStore } from './editJournalStore'

vi.mock('../api/sceneReview', () => ({ estimateSceneReview: vi.fn(), reviewScene: vi.fn() }))
vi.mock('../api/editJournal', () => ({
  getEditJournal: vi.fn().mockResolvedValue({ journal: { entries: {} }, revision: 1 }),
  putEditJournal: vi.fn().mockResolvedValue({ revision: 2 }),
  putEditJournalKeepalive: vi.fn().mockResolvedValue(null),
}))

const LINE = 'Ah. 😀 Vous ne cédez pas la toile.'

const DOC_NODES = [
  { id: 'START', line: LINE, choices: [{ choiceId: 'c1', text: 'Je la garde.' }, { text: 'Non.' }] },
  { id: 'N1', line: 'Comme une toile.', choices: [] },
]

const graphNode = (n: (typeof DOC_NODES)[number]): Node => ({
  id: n.id,
  type: 'dialogueNode',
  position: { x: 0, y: 0 },
  data: { id: n.id, speaker: 'Grish', line: n.line, choices: n.choices },
})

function openScene(documentId = 'forgeron.json') {
  useGraphStore.setState({
    documentId,
    document: { title: 'Forgeron', nodes: DOC_NODES } as never,
    nodes: DOC_NODES.map(graphNode),
    edges: [],
  })
}

const start = LINE.indexOf('pas la toile') // positions UTF-16, comme `String` (l'emoji en compte deux)

const note = (overrides: Partial<SceneReviewNote> = {}): SceneReviewNote => ({
  id: 'n-1',
  node_id: 'START',
  field: 'line',
  choice_id: null,
  start,
  end: start + 'pas la toile'.length,
  excerpt: 'pas la toile',
  kind: 'quality',
  title: 'Image reprise',
  comment: 'La toile revient.',
  related: [{ node_id: 'N1', field: 'line', choice_id: null, start: 10, end: 15, excerpt: 'toile' }],
  ...overrides,
})

describe('sceneReviewStore (story 20.14 lot B)', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    useSceneReviewStore.getState().reset()
    openScene()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it('une passe : requête avec les clés de réponse, notes et heure gardées', async () => {
    vi.mocked(sceneReviewAPI.reviewScene).mockResolvedValue({
      notes: [note()],
      reviewed_at: '2026-12-17T11:20:00+00:00',
      call_id: 'call-1',
      cost_usd: 0.01,
      cost_eur: 0.0092,
      model_id: 'gpt-6.2-sol',
    })
    await act(() => useSceneReviewStore.getState().review())
    const request = vi.mocked(sceneReviewAPI.reviewScene).mock.calls[0][0]
    expect(request.dialogue_id).toBe('forgeron.json')
    const start = request.dialogue_nodes.find((n) => n.id === 'START') as { choices: Array<Record<string, unknown>> }
    expect(start.choices[0].choiceId).toBe('c1')
    expect(start.choices[1].choiceId).toBeUndefined()
    const state = useSceneReviewStore.getState()
    expect(state.status).toBe('done')
    expect(state.notes).toHaveLength(1)
    expect(state.reviewedAt).toBe('2026-12-17T11:20:00+00:00')
  })

  it.each([
    [429, 'Budget atteint'],
    [502, 'pas produit de relecture'],
  ])('erreur %s : message lisible, aucune note', async (status, message) => {
    vi.mocked(sceneReviewAPI.reviewScene).mockRejectedValue({ response: { status } })
    await act(() => useSceneReviewStore.getState().review())
    const state = useSceneReviewStore.getState()
    expect(state.status).toBe('error')
    expect(state.error).toContain(message)
    expect(state.notes).toEqual([])
  })

  it('422 : « Scène vide » seulement pour le code `scene_empty`', async () => {
    vi.mocked(sceneReviewAPI.reviewScene).mockRejectedValueOnce({
      response: { status: 422, data: { error: { code: 'scene_empty', message: 'Scène vide : rien à relire.' } } },
    })
    await act(() => useSceneReviewStore.getState().review())
    expect(useSceneReviewStore.getState().error).toBe('Scène vide : rien à relire.')
    vi.mocked(sceneReviewAPI.reviewScene).mockRejectedValueOnce({
      response: { status: 422, data: { error: { code: 'VALIDATION_ERROR' } } },
    })
    await act(() => useSceneReviewStore.getState().review())
    expect(useSceneReviewStore.getState().error).toBe('La scène n’a pas pu être relue.')
  })

  it('l’estimation n’écrit rien dans le document (pas d’enregistrement à l’ouverture du popover)', async () => {
    vi.mocked(sceneReviewAPI.estimateSceneReview).mockResolvedValue({
      prompt_tokens: 1,
      completion_tokens: 1,
      estimated_cost_usd: 0,
      estimated_cost_eur: 0,
      model_id: 'm',
    })
    const ensure = vi.spyOn(useGraphStore.getState(), 'ensureSceneStored')
    useGraphStore.setState({ ensureSceneStored: ensure } as never)
    await act(() => useSceneReviewStore.getState().refreshEstimate())
    expect(sceneReviewAPI.estimateSceneReview).toHaveBeenCalledTimes(1)
    expect(ensure).not.toHaveBeenCalled()
    vi.mocked(sceneReviewAPI.reviewScene).mockResolvedValue({
      notes: [], reviewed_at: 'x', call_id: null, cost_usd: 0, cost_eur: 0, model_id: 'm',
    })
    await act(() => useSceneReviewStore.getState().review())
    expect(ensure).toHaveBeenCalledTimes(1)
  })

  it('une frappe qui ne touche aucun passage garde le même tableau et les mêmes soulignements', () => {
    useSceneReviewStore.setState({ dialogueId: 'forgeron.json', notes: [note()], reviewedAt: 'x', status: 'done' })
    const notesHook = renderHook(() => useVisibleReviewNotes())
    const highlightsHook = renderHook(() => useReviewHighlights('START', 'line', null))
    const otherHook = renderHook(() => useVisibleReviewNotes())
    const notesBefore = notesHook.result.current
    const highlightsBefore = highlightsHook.result.current
    expect(notesBefore).toHaveLength(1)
    expect(otherHook.result.current).toBe(notesBefore)
    act(() => {
      useGraphStore.setState({
        document: { title: 'Forgeron', nodes: [DOC_NODES[0], { ...DOC_NODES[1], line: 'Comme une toile. Oui.' }] } as never,
      })
    })
    expect(notesHook.result.current).toBe(notesBefore)
    expect(highlightsHook.result.current).toBe(highlightsBefore)
  })

  it('réseau coupé : message réseau', async () => {
    vi.mocked(sceneReviewAPI.reviewScene).mockRejectedValue(new Error('Network Error'))
    await act(() => useSceneReviewStore.getState().review())
    expect(useSceneReviewStore.getState().error).toContain('Réseau indisponible')
  })

  it('estimation : euros du serveur, relancée une fois 300 ms après la dernière demande', async () => {
    vi.useFakeTimers()
    vi.mocked(sceneReviewAPI.estimateSceneReview).mockResolvedValue({
      prompt_tokens: 9000,
      completion_tokens: 2500,
      estimated_cost_usd: 0.05,
      estimated_cost_eur: 0.046,
      model_id: 'gpt-6.2-sol',
    })
    const store = useSceneReviewStore.getState()
    store.scheduleEstimate()
    vi.advanceTimersByTime(100)
    store.scheduleEstimate()
    vi.advanceTimersByTime(SCENE_REVIEW_ESTIMATE_DELAY_MS - 1)
    expect(sceneReviewAPI.estimateSceneReview).not.toHaveBeenCalled()
    await act(async () => {
      vi.advanceTimersByTime(1)
      await vi.runAllTimersAsync()
    })
    expect(sceneReviewAPI.estimateSceneReview).toHaveBeenCalledTimes(1)
    expect(useSceneReviewStore.getState().estimate).toEqual({ tokens: 11500, costEur: 0.046 })
  })

  it('ignorer retire la note jusqu’à la fin de la session', () => {
    useSceneReviewStore.setState({ dialogueId: 'forgeron.json', notes: [note()], reviewedAt: 'x', status: 'done' })
    useSceneReviewStore.getState().ignore('n-1')
    const { notes, ignored } = useSceneReviewStore.getState()
    expect(visibleReviewNotes(notes, ignored, DOC_NODES)).toEqual([])
  })

  it('ignorer écrit la note au journal d’édition : une passe suivante ne la remontre pas (20.17)', async () => {
    useEditJournalStore.getState().reset()
    await act(async () => {
      await useEditJournalStore.getState().load('forgeron.json', { canWrite: true })
    })
    useSceneReviewStore.setState({ dialogueId: 'forgeron.json', notes: [note()], reviewedAt: 'x', status: 'done' })
    useSceneReviewStore.getState().ignore('n-1')
    expect(useEditJournalStore.getState().entries.START?.dismissed).toEqual([
      { rule: 'quality', nodeId: 'START', field: 'line', choiceId: null, span: 'pas la toile' },
    ])
    // Nouvelle passe (autre id, même passage) : écartée par le journal, pas par la session.
    useSceneReviewStore.setState({ notes: [note({ id: 'n-9' })], ignored: new Set() })
    const { result } = renderHook(() => useVisibleReviewNotes())
    expect(result.current).toEqual([])
    // Le passage change : la note revient.
    const other = visibleReviewNotes([note({ id: 'n-9', kind: 'language' })], new Set(), DOC_NODES, useEditJournalStore.getState().entries.START?.dismissed)
    expect(other).toHaveLength(1)
    act(() => useEditJournalStore.getState().reset())
  })

  it('un passage retouché périme la note ; un passage lié retouché seul part', () => {
    const notes = [note()]
    expect(visibleReviewNotes(notes, new Set(), DOC_NODES)).toHaveLength(1)
    const edited = [{ ...DOC_NODES[0], line: LINE.replace('toile', 'voile') }, DOC_NODES[1]]
    expect(visibleReviewNotes(notes, new Set(), edited)).toEqual([])
    const relatedEdited = [DOC_NODES[0], { ...DOC_NODES[1], line: 'Comme un voile.' }]
    expect(visibleReviewNotes(notes, new Set(), relatedEdited)[0].related).toEqual([])
  })

  it('réponse visée par sa clé `choiceKeyOf`', () => {
    const onChoice = note({ id: 'n-2', field: 'choice', choice_id: '__idx_1', start: 0, end: 3, excerpt: 'Non', related: [] })
    expect(visibleReviewNotes([onChoice], new Set(), DOC_NODES)).toHaveLength(1)
    expect(highlightsOf([onChoice], 'START', 'choice', '__idx_1')).toEqual([{ start: 0, end: 3, noteId: 'n-2' }])
    expect(highlightsOf([onChoice], 'START', 'choice', 'c1')).toEqual([])
  })

  it('passages soulignés : celui de la note et ses passages liés', () => {
    expect(highlightsOf([note()], 'N1', 'line', null)).toEqual([{ start: 10, end: 15, noteId: 'n-1' }])
    expect(highlightsOf([note()], 'START', 'line', null)).toEqual([
      { start, end: start + 'pas la toile'.length, noteId: 'n-1' },
    ])
  })

  it('un autre dialogue vide notes, ignorées et estimation', async () => {
    vi.mocked(sceneReviewAPI.reviewScene).mockResolvedValue({
      notes: [note()],
      reviewed_at: 'x',
      call_id: null,
      cost_usd: 0,
      cost_eur: 0,
      model_id: 'm',
    })
    await act(() => useSceneReviewStore.getState().review())
    useSceneReviewStore.getState().ignore('other')
    act(() => openScene('autre.json'))
    const state = useSceneReviewStore.getState()
    expect(state.notes).toEqual([])
    expect(state.ignored.size).toBe(0)
    expect(state.reviewedAt).toBeNull()
  })
})
