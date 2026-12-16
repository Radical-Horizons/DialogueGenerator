/**
 * Options sur place et première réplique (story 20.11 lot C) : matrice de la spec côté store —
 * Variante, parcours avec retouche, CTRL+Z, Rejeter, Garder (rang inscrit), cible changée,
 * ouverture d'une scène vide, budget. Client API espionné, flux SSE simulé : aucun appel LLM.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from '@testing-library/react'
import { useGraphStore } from './graphStore'
import {
  generatedKey,
  MAX_REPLY_OPTIONS,
  openingSlotKey,
  TARGET_CHANGED_MESSAGE,
  useWriteSlotStore,
  variantKey,
  type WriteSlotTarget,
} from './writeSlotStore'
import { cancelGenerateNodeJob, createGenerateNodeJob } from '../api/graphGenerationJobs'
import { cancelGenerationJob, createGenerationJob } from '../api/dialogues'
import { postOptionKept } from '../api/llmUsage'
import { getBudget } from '../api/costs'
import { commitNodeText } from '../components/scene/nodeTextField'

vi.mock('../api/graphGenerationJobs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/graphGenerationJobs')>()),
  createGenerateNodeJob: vi.fn(),
  cancelGenerateNodeJob: vi.fn(),
}))

vi.mock('../api/dialogues', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/dialogues')>()),
  createGenerationJob: vi.fn(),
  cancelGenerationJob: vi.fn(),
}))

vi.mock('../api/llmUsage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/llmUsage')>()),
  postOptionKept: vi.fn(),
}))

vi.mock('../api/costs', () => ({
  getBudget: vi.fn().mockResolvedValue({ quota: 20, amount: 1, percentage: 5, remaining: 19 }),
}))

vi.mock('../api/documents', () => ({
  getDocument: vi.fn(),
  getLayout: vi.fn().mockRejectedValue(new Error('pas de layout')),
  putDocument: vi.fn(),
  putLayout: vi.fn(),
  putDocumentKeepalive: vi.fn(),
  putLayoutKeepalive: vi.fn(),
}))

vi.mock('../utils/graphJournal', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/graphJournal')>()),
  writeJournalEntry: vi.fn().mockResolvedValue(undefined),
  acknowledgeJournal: vi.fn().mockResolvedValue(undefined),
  readJournalEntry: vi.fn().mockResolvedValue(null),
  discardJournal: vi.fn().mockResolvedValue(undefined),
}))

class FakeEventSource {
  static readonly CONNECTING = 0
  static readonly OPEN = 1
  static readonly CLOSED = 2
  static instances: FakeEventSource[] = []
  readyState = 1
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  onerror: (() => void) | null = null
  constructor(readonly url: string) {
    FakeEventSource.instances.push(this)
  }
  addEventListener() {}
  close() {
    this.readyState = 2
  }
  emit(data: Record<string, unknown>) {
    this.onmessage?.({ data: JSON.stringify(data) })
  }
}

const SCENE = 'forge'
const DOC = {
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
const TARGET: WriteSlotTarget = { parentNodeId: 'START', choiceIndex: 1, outcome: null, speaker: 'Grish' }
const GK = generatedKey(SCENE, 'gen-1')
const VK = variantKey(SCENE, 'gen-1')

const result = (line: string, choice = 'Adieu.') => ({
  node: { id: 'gen-x', speaker: 'Grish', line, choices: [{ choiceId: 'g0', text: choice }] },
  suggested_connections: [{ from: 'START', to: 'gen-x', via_choice_index: 1, connection_type: 'choice' }],
  parent_node_id: 'START',
})

async function load(doc: unknown = DOC, id = SCENE) {
  await act(async () => {
    await useGraphStore.getState().loadDialogueFromRawJson(JSON.stringify(doc), id)
  })
}

const source = () => FakeEventSource.instances[FakeEventSource.instances.length - 1]
const reply = (gk = GK) => useWriteSlotStore.getState().replies[gk]
const node = (id: string) => useGraphStore.getState().nodes.find((n) => n.id === id)
const lineOf = (id: string) => node(id)?.data?.line
const startChoices = () => node('START')?.data?.choices as Array<{ choiceId: string; targetNode?: string }>

let jobCount = 0
const realAccept = useGraphStore.getState().acceptNode
/** `acceptNode` sans réseau : le statut seul, comme la mise à jour optimiste du store. */
const acceptLocally = vi.fn(async (nodeId: string) => {
  useGraphStore.setState((state) => ({
    nodes: state.nodes.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, status: 'accepted' } } : n)),
  }))
})
async function complete(line: string, callId: string, cost = 0.02) {
  await act(async () => {
    source().emit({ type: 'complete', result: result(line), cost_usd: cost, call_id: callId })
  })
}

/** Première réplique reçue (option 1) : `gen-1`, reliée à la réponse 02. */
async function firstReply() {
  vi.mocked(createGenerateNodeJob).mockResolvedValueOnce({ job_id: 'job-0', stream_url: '/jobs/job-0/stream', status: 'running' })
  vi.mocked(createGenerateNodeJob).mockImplementation(async () => {
    jobCount += 1
    return { job_id: `job-${jobCount}`, stream_url: `/jobs/job-${jobCount}/stream`, status: 'running' }
  })
  await act(async () => {
    await useWriteSlotStore.getState().generate(TARGET, { expectedTokens: 4000 })
  })
  await act(async () => {
    source().emit({
      type: 'complete',
      result: {
        ...result('Je pars donc.'),
        node: { id: 'gen-1', speaker: 'Grish', line: 'Je pars donc.', choices: [{ choiceId: 'g0', text: 'Adieu.' }] },
        suggested_connections: [{ from: 'START', to: 'gen-1', via_choice_index: 1, connection_type: 'choice' }],
      },
      cost_usd: 0.02,
      call_id: 'call-1',
    })
  })
  await vi.waitFor(() => expect(reply()).toBeDefined())
}

async function variant(line: string, callId: string) {
  await act(async () => {
    await useWriteSlotStore.getState().variant('gen-1')
  })
  await complete(line, callId)
  await vi.waitFor(() => expect(useWriteSlotStore.getState().generations[VK]).toBeUndefined())
}

describe('writeSlotStore — options sur place (story 20.11 lot C)', () => {
  beforeEach(async () => {
    FakeEventSource.instances = []
    jobCount = 0
    vi.stubGlobal('EventSource', FakeEventSource)
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => {
      callback()
      return 1
    })
    vi.stubGlobal('cancelAnimationFrame', () => {})
    vi.mocked(createGenerateNodeJob).mockReset()
    vi.mocked(cancelGenerateNodeJob).mockReset()
    vi.mocked(createGenerationJob).mockReset()
    vi.mocked(cancelGenerationJob).mockReset()
    vi.mocked(postOptionKept).mockReset()
    vi.mocked(postOptionKept).mockResolvedValue({ call_id: 'x', option_rank: 1, option_count: 1 })
    useWriteSlotStore.getState().reset()
    useGraphStore.getState().resetGraph()
    await load()
  })

  afterEach(() => {
    useGraphStore.setState({ acceptNode: realAccept })
    useWriteSlotStore.getState().reset()
    vi.unstubAllGlobals()
  })

  it('réplique reçue : une option, affichée, call_id gardé ; aucun job avant le geste', async () => {
    expect(createGenerateNodeJob).not.toHaveBeenCalled()
    await firstReply()
    expect(reply()).toMatchObject({ nodeId: 'gen-1', shown: 0, folded: false })
    expect(reply().options).toHaveLength(1)
    expect(reply().options[0]).toMatchObject({ line: 'Je pars donc.', callId: 'call-1', costUsd: 0.02 })
    expect(reply().source).toMatchObject({ kind: 'continuation', parentNodeId: 'START', choiceKey: 'c-b' })
  })

  it('Variante : un job par clic, cible remise ouverte dans la requête, « OPTION 2 SUR 2 » affichée', async () => {
    await firstReply()
    await act(async () => {
      const first = useWriteSlotStore.getState().variant('gen-1')
      const second = useWriteSlotStore.getState().variant('gen-1')
      await Promise.all([first, second])
    })
    expect(createGenerateNodeJob).toHaveBeenCalledTimes(2)
    const request = vi.mocked(createGenerateNodeJob).mock.calls[1][0]
    expect(request.target_choice_index).toBe(1)
    const parentChoices = (request.parent_node_content as { choices: Array<{ targetNode?: string }> }).choices
    expect(parentChoices[1].targetNode).toBe('END')
    expect((request.dialogue_nodes ?? []).some((n) => (n as { id?: string }).id === 'gen-1')).toBe(false)

    await complete('Je reste, finalement.', 'call-2')
    await vi.waitFor(() => expect(reply().options).toHaveLength(2))
    expect(reply().shown).toBe(1)
    expect(lineOf('gen-1')).toBe('Je reste, finalement.')
    expect(startChoices()[1].targetNode).toBe('gen-1')
    expect(useWriteSlotStore.getState().generated[GK]).toMatchObject({ line: 'Je reste, finalement.' })
  })

  it('Parcourir après retouche de l’option 1 : revenir à 1 rend le texte retouché', async () => {
    await firstReply()
    act(() => commitNodeText('gen-1', 'line', 'Je pars, donc.'))
    await variant('Je reste.', 'call-2')
    expect(lineOf('gen-1')).toBe('Je reste.')
    act(() => useWriteSlotStore.getState().showOption('gen-1', 0))
    expect(reply().shown).toBe(0)
    expect(lineOf('gen-1')).toBe('Je pars, donc.')
    act(() => useWriteSlotStore.getState().showOption('gen-1', 1))
    expect(lineOf('gen-1')).toBe('Je reste.')
  })

  it('changer d’option n’ajoute aucune étape d’annulation', async () => {
    await firstReply()
    await variant('Je reste.', 'call-2')
    const before = useGraphStore.getState().undoStack.length
    act(() => useWriteSlotStore.getState().showOption('gen-1', 0))
    act(() => useWriteSlotStore.getState().showOption('gen-1', 1))
    expect(useGraphStore.getState().undoStack.length).toBe(before)
  })

  it('Tout retirer : 3 options puis CTRL+Z, la réplique et ses options disparaissent', async () => {
    await firstReply()
    await variant('Deux.', 'call-2')
    await variant('Trois.', 'call-3')
    expect(reply().options).toHaveLength(3)
    act(() => useGraphStore.getState().undo())
    expect(node('gen-1')).toBeUndefined()
    expect(startChoices()[1].targetNode).toBe('END')
  })

  it('Rejeter avec 2 options : 1 reste ; Rejeter encore : la réplique est retirée', async () => {
    const rejectNode = vi.fn().mockResolvedValue(undefined)
    const realReject = useGraphStore.getState().rejectNode
    useGraphStore.setState({ rejectNode })
    try {
      await firstReply()
      await variant('Deux.', 'call-2')
      await act(async () => {
        await useWriteSlotStore.getState().rejectOption('gen-1')
      })
      expect(reply().options).toHaveLength(1)
      expect(lineOf('gen-1')).toBe('Je pars donc.')
      expect(rejectNode).not.toHaveBeenCalled()
      await act(async () => {
        await useWriteSlotStore.getState().rejectOption('gen-1')
      })
      expect(rejectNode).toHaveBeenCalledWith('gen-1')
      expect(reply()).toBeUndefined()
    } finally {
      useGraphStore.setState({ rejectNode: realReject })
    }
  })

  it('Garder l’option 2 sur 3 : réplique validée, autres écartées, rang inscrit au suivi d’usage', async () => {
    await firstReply()
    await variant('Deux.', 'call-2')
    await variant('Trois.', 'call-3')
    act(() => useWriteSlotStore.getState().showOption('gen-1', 1))
    useGraphStore.setState({ acceptNode: acceptLocally })
    await act(async () => {
      await useWriteSlotStore.getState().keepOption('gen-1')
    })
    expect(acceptLocally).toHaveBeenCalledWith('gen-1')
    expect(node('gen-1')?.data?.status).toBe('accepted')
    expect(lineOf('gen-1')).toBe('Deux.')
    expect(reply()).toBeUndefined()
    expect(postOptionKept).toHaveBeenCalledWith('call-2', {
      dialogue_id: SCENE,
      node_id: 'gen-1',
      option_rank: 2,
      option_count: 3,
    })
  })

  it('Garder : un échec du suivi d’usage reste silencieux (journalisé), la réplique est validée', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.mocked(postOptionKept).mockRejectedValue(new Error('réseau'))
    await firstReply()
    useGraphStore.setState({ acceptNode: acceptLocally })
    await act(async () => {
      await useWriteSlotStore.getState().keepOption('gen-1')
    })
    expect(node('gen-1')?.data?.status).toBe('accepted')
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('au plus 4 options : Variante refusée, Réessayer remplace l’option affichée', async () => {
    await firstReply()
    for (let index = 2; index <= MAX_REPLY_OPTIONS; index += 1) await variant(`Option ${index}.`, `call-${index}`)
    expect(reply().options).toHaveLength(MAX_REPLY_OPTIONS)
    const calls = vi.mocked(createGenerateNodeJob).mock.calls.length
    let started = true
    await act(async () => {
      started = await useWriteSlotStore.getState().variant('gen-1')
    })
    expect(started).toBe(false)
    expect(createGenerateNodeJob).toHaveBeenCalledTimes(calls)

    act(() => useWriteSlotStore.getState().showOption('gen-1', 1))
    await act(async () => {
      await useWriteSlotStore.getState().retryOption('gen-1')
    })
    await complete('Remplacée.', 'call-9')
    await vi.waitFor(() => expect(reply().options[1].line).toBe('Remplacée.'))
    expect(reply().options).toHaveLength(MAX_REPLY_OPTIONS)
    expect(reply().shown).toBe(1)
    expect(lineOf('gen-1')).toBe('Remplacée.')
  })

  it('Cible changée pendant la variante : rien n’est posé, l’emplacement le dit, le texte reçu reste', async () => {
    await firstReply()
    await act(async () => {
      await useWriteSlotStore.getState().variant('gen-1')
    })
    act(() => useGraphStore.getState().removeChoice('START', 'c-b'))
    await complete('Trop tard.', 'call-2')
    await vi.waitFor(() => expect(useWriteSlotStore.getState().generations[VK]?.status).toBe('error'))
    const generation = useWriteSlotStore.getState().generations[VK]
    expect(generation.error).toMatchObject({ code: 'target', message: TARGET_CHANGED_MESSAGE })
    expect(generation.draft?.line).toBe('Trop tard.')
    expect(reply().options).toHaveLength(1)
    expect(lineOf('gen-1')).toBe('Je pars donc.')
  })

  it('ÉCHAP replie sans rejeter ; Rouvrir rend les options', async () => {
    await firstReply()
    act(() => useWriteSlotStore.getState().fold('gen-1'))
    expect(reply()).toMatchObject({ folded: true })
    expect(node('gen-1')).toBeDefined()
    act(() => useWriteSlotStore.getState().unfold('gen-1'))
    expect(reply()).toMatchObject({ folded: false })
  })

  it('Régénérer une réplique existante : son texte devient l’option 1 et une variante s’écrit', async () => {
    await load({
      schemaVersion: '1.1.0',
      nodes: [
        { id: 'START', speaker: 'Grish', line: 'Bonjour.', choices: [{ choiceId: 'c-a', text: 'Réparez.', targetNode: 'gen-1' }] },
        { id: 'gen-1', speaker: 'Grish', line: 'Je répare.', choices: [] },
      ],
    })
    vi.mocked(createGenerateNodeJob).mockResolvedValue({ job_id: 'job-r', stream_url: '/jobs/job-r/stream', status: 'running' })
    await act(async () => {
      await useWriteSlotStore.getState().regenerate('gen-1')
    })
    expect(reply().options.map((o) => o.line)).toEqual(['Je répare.'])
    expect(createGenerateNodeJob).toHaveBeenCalledTimes(1)
    const request = vi.mocked(createGenerateNodeJob).mock.calls[0][0]
    expect(request.target_choice_index).toBe(0)
    expect((request.parent_node_content as { choices: Array<{ targetNode?: string }> }).choices[0].targetNode).toBe('END')
    await complete('Je ne répare rien.', 'call-r')
    await vi.waitFor(() => expect(reply().options).toHaveLength(2))
    expect(lineOf('gen-1')).toBe('Je ne répare rien.')
  })
})

describe('writeSlotStore — première réplique d’une scène vide (story 20.11 lot C)', () => {
  const OPENING_KEY = openingSlotKey(SCENE)

  beforeEach(async () => {
    FakeEventSource.instances = []
    vi.stubGlobal('EventSource', FakeEventSource)
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => {
      callback()
      return 1
    })
    vi.stubGlobal('cancelAnimationFrame', () => {})
    vi.mocked(createGenerateNodeJob).mockReset()
    vi.mocked(createGenerationJob).mockReset()
    vi.mocked(createGenerationJob).mockResolvedValue({ job_id: 'open-1', stream_url: '/open/open-1/stream', status: 'running' })
    useWriteSlotStore.getState().reset()
    useGraphStore.getState().resetGraph()
    await load({ schemaVersion: '1.1.0', nodes: [] })
  })

  afterEach(() => {
    useWriteSlotStore.getState().reset()
    vi.unstubAllGlobals()
  })

  it('CTRL+↵ : un job de la page Générer, START créé avec ses options, teinte, une étape d’annulation', async () => {
    await act(async () => {
      const first = useWriteSlotStore.getState().generateOpening('Grish')
      const second = useWriteSlotStore.getState().generateOpening('Grish')
      await Promise.all([first, second])
    })
    expect(createGenerationJob).toHaveBeenCalledTimes(1)
    expect(createGenerationJob).toHaveBeenCalledWith(expect.objectContaining({ dialogue_id: SCENE, reasoning_summary: 'auto' }))
    expect(createGenerateNodeJob).not.toHaveBeenCalled()
    expect(source().url).toBe('/open/open-1/stream')
    await act(async () => {
      source().emit({
        type: 'complete',
        result: {
          json_content: JSON.stringify([{ speaker: 'Grish', line: 'Qui va là ?', choices: [{ text: 'Un ami.' }] }]),
          title: 'Ouverture',
        },
        call_id: 'call-open',
      })
    })
    await vi.waitFor(() => expect(node('START')).toBeDefined())
    expect(lineOf('START')).toBe('Qui va là ?')
    const gk = generatedKey(SCENE, 'START')
    expect(reply(gk)).toMatchObject({ source: { kind: 'opening' }, shown: 0 })
    expect(reply(gk).options[0].callId).toBe('call-open')
    expect(useWriteSlotStore.getState().generated[gk]).toMatchObject({ line: 'Qui va là ?' })
    expect(useWriteSlotStore.getState().generations[OPENING_KEY]).toBeUndefined()

    act(() => useGraphStore.getState().undo())
    expect(useGraphStore.getState().nodes.filter((n) => n.type === 'dialogueNode')).toEqual([])
  })

  it('429 : plafond atteint, Générer la première réplique refusée ensuite', async () => {
    vi.mocked(createGenerationJob).mockRejectedValue(
      Object.assign(new Error('quota'), { response: { status: 429, data: { error: { code: 'QUOTA_EXCEEDED', message: 'Budget atteint' } } } }),
    )
    vi.mocked(getBudget).mockResolvedValueOnce({ quota: 20, amount: 20, percentage: 100, remaining: 0 })
    await act(async () => {
      await useWriteSlotStore.getState().generateOpening('Grish')
    })
    expect(useWriteSlotStore.getState().reachedBudget).toMatchObject({ quota: 20 })
    let started = true
    await act(async () => {
      started = await useWriteSlotStore.getState().generateOpening('Grish')
    })
    expect(started).toBe(false)
    expect(createGenerationJob).toHaveBeenCalledTimes(1)
  })

  it('une réplique écrite entre-temps : rien n’est posé, le texte reçu reste dans l’emplacement', async () => {
    await act(async () => {
      await useWriteSlotStore.getState().generateOpening('Grish')
    })
    act(() => {
      useGraphStore.getState().addNode({
        id: 'START',
        type: 'dialogueNode',
        position: { x: 0, y: 0 },
        data: { id: 'START', speaker: 'Grish', line: 'Tapée.', choices: [] },
      })
    })
    await act(async () => {
      source().emit({
        type: 'complete',
        result: { json_content: JSON.stringify([{ speaker: 'Grish', line: 'Reçue.', choices: [] }]) },
        call_id: 'call-open',
      })
    })
    await vi.waitFor(() => expect(useWriteSlotStore.getState().generations[OPENING_KEY]?.status).toBe('error'))
    expect(lineOf('START')).toBe('Tapée.')
    expect(useWriteSlotStore.getState().generations[OPENING_KEY].draft?.line).toBe('Reçue.')
  })
})
