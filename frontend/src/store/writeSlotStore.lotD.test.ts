/**
 * Emplacement à écrire, story 20.11 lot D : « 4 ISSUES » en groupe (un job par issue vide, consigne
 * commune, refus de budget sans aucun départ), première cible ouverte d'une réplique, reprise des
 * jobs après un rechargement (sessionStorage, flux rouvert, job introuvable oublié sans bruit).
 * Client API espionné, flux SSE simulé : aucun appel LLM.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from '@testing-library/react'
import { useGraphStore } from './graphStore'
import {
  firstOpenTarget,
  freeOutcomesOf,
  isGroupTarget,
  resetBudgetWarningForTests,
  useWriteSlotStore,
  writeSlotKey,
  type WriteSlotTarget,
} from './writeSlotStore'
import { cancelGenerateNodeJob, createGenerateNodeJob } from '../api/graphGenerationJobs'
import { GRAPH_DEFAULT_REPLY_INSTRUCTION } from '../utils/sceneSheet'
import { getBudget } from '../api/costs'
import { toastManager } from './toastStore'

vi.mock('../api/graphGenerationJobs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/graphGenerationJobs')>()),
  createGenerateNodeJob: vi.fn(),
  cancelGenerateNodeJob: vi.fn(),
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
const JOBS_STORAGE_KEY = 'dialogueGenerator.writeSlotJobs.v1'

const TESTED_DOC = {
  schemaVersion: '1.1.0',
  nodes: [
    {
      id: 'START',
      speaker: 'Grish',
      line: 'Bonjour.',
      choices: [
        { choiceId: 'c-t', text: 'Forcez.', test: 'Force+Athlétisme:8' },
        { choiceId: 'c-u', text: 'Rusez.', test: 'Ruse+Discrétion:8', testSuccessNode: 'node-ok' },
      ],
    },
    { id: 'node-ok', speaker: 'Grish', line: 'Bien joué.' },
  ],
}

const GROUP: WriteSlotTarget = { parentNodeId: 'START', choiceIndex: 0, outcome: null, speaker: 'Grish' }
const GROUP_KEY = writeSlotKey(SCENE, GROUP)

async function load(doc: unknown = TESTED_DOC, id = SCENE) {
  await act(async () => {
    await useGraphStore.getState().loadDialogueFromRawJson(JSON.stringify(doc), id)
  })
}

async function generate(target: WriteSlotTarget = GROUP, expectedTokens = 4000) {
  let launched = false
  await act(async () => {
    launched = await useWriteSlotStore.getState().generate(target, { expectedTokens })
  })
  return launched
}

const nodes = () => useGraphStore.getState().nodes
const jobRequests = () => vi.mocked(createGenerateNodeJob).mock.calls.map(([request]) => request)
const persisted = () => JSON.parse(sessionStorage.getItem(JOBS_STORAGE_KEY) ?? '{}') as Record<string, { jobId: string; streamUrl: string }>

describe('writeSlotStore — 20.11 lot D', () => {
  beforeEach(async () => {
    FakeEventSource.instances = []
    sessionStorage.clear()
    vi.stubGlobal('EventSource', FakeEventSource)
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => {
      callback()
      return 1
    })
    vi.stubGlobal('cancelAnimationFrame', () => {})
    let job = 0
    vi.mocked(createGenerateNodeJob).mockReset()
    vi.mocked(createGenerateNodeJob).mockImplementation(async () => {
      job += 1
      return { job_id: `job-${job}`, stream_url: `/jobs/job-${job}/stream`, status: 'running' }
    })
    vi.mocked(cancelGenerateNodeJob).mockReset()
    useWriteSlotStore.getState().reset()
    useGraphStore.getState().resetGraph()
    await load()
  })

  afterEach(() => {
    useWriteSlotStore.getState().reset()
    sessionStorage.clear()
    vi.unstubAllGlobals()
  })

  describe('« 4 ISSUES » en groupe', () => {
    it('réponse testée sans issue nommée = groupe ; issue nommée ou réponse sans test non', () => {
      expect(isGroupTarget(nodes(), GROUP)).toBe(true)
      expect(isGroupTarget(nodes(), { ...GROUP, outcome: 'failure' })).toBe(false)
      expect(freeOutcomesOf(nodes(), 'START', 1)).toEqual(['critical-failure', 'failure', 'critical-success'])
    })

    it('CTRL+↵ : un job par issue vide, chacun sur son issue, consigne commune, chacun dans son emplacement', async () => {
      act(() => useWriteSlotStore.getState().setInstructions(GROUP_KEY, 'Il force la porte.'))
      act(() => useWriteSlotStore.getState().openGraphSlot(GROUP))
      expect(await generate()).toBe(true)

      expect(jobRequests().map((request) => request.target_outcome)).toEqual([
        'critical-failure',
        'failure',
        'success',
        'critical-success',
      ])
      for (const request of jobRequests()) {
        expect(request).toMatchObject({ target_choice_index: 0 })
        expect(request.user_instructions).toContain('Il force la porte.')
      }
      const { generations, instructions, graphSlot } = useWriteSlotStore.getState()
      for (const outcome of ['critical-failure', 'failure', 'success', 'critical-success'] as const) {
        expect(generations[writeSlotKey(SCENE, { ...GROUP, outcome })]).toMatchObject({
          status: 'streaming',
          target: { choiceIndex: 0, outcome },
          expectedTokens: 1000,
        })
      }
      expect(generations[GROUP_KEY]).toBeUndefined()
      expect(instructions[GROUP_KEY]).toBeUndefined()
      expect(graphSlot).toBeNull()
    })

    it('issue déjà écrite : seules les vides partent ; consigne vide = consigne par défaut', async () => {
      expect(await generate({ ...GROUP, choiceIndex: 1 })).toBe(true)
      expect(jobRequests().map((request) => request.target_outcome)).toEqual(['critical-failure', 'failure', 'critical-success'])
      expect(jobRequests()[0].user_instructions).toContain(GRAPH_DEFAULT_REPLY_INSTRUCTION)
    })

    it('une issue déjà en écriture ne repart pas', async () => {
      await generate({ ...GROUP, outcome: 'failure' })
      vi.mocked(createGenerateNodeJob).mockClear()
      await generate()
      expect(jobRequests().map((request) => request.target_outcome)).toEqual(['critical-failure', 'success', 'critical-success'])
    })

    it('budget à 92 % : les jobs partent et un seul avertissement le dit (repris de la page Générer)', async () => {
      resetBudgetWarningForTests()
      vi.mocked(getBudget).mockResolvedValue({ quota: 20, amount: 18.4, percentage: 92, remaining: 1.6 } as never)
      const shown = vi.spyOn(toastManager, 'show')
      try {
        expect(await generate()).toBe(true)
        await act(async () => {})
        expect(createGenerateNodeJob).toHaveBeenCalledTimes(4)
        const warnings = shown.mock.calls.filter(([message]) => String(message).startsWith('Budget atteint à'))
        expect(warnings).toHaveLength(1)
        expect(warnings[0][0]).toMatch(/92.*restants/)
        expect(warnings[0][1]).toBe('warning')
      } finally {
        shown.mockRestore()
        vi.mocked(getBudget).mockResolvedValue({ quota: 20, amount: 1, percentage: 5, remaining: 19 } as never)
      }
    })

    it('budget à 50 % : aucun avertissement', async () => {
      resetBudgetWarningForTests()
      const shown = vi.spyOn(toastManager, 'show')
      try {
        await generate({ ...GROUP, outcome: 'failure' })
        await act(async () => {})
        expect(shown.mock.calls.some(([message]) => String(message).startsWith('Budget atteint à'))).toBe(false)
      } finally {
        shown.mockRestore()
      }
    })

    it('429 : rien ne part, la raison se dit dans l’emplacement du groupe', async () => {
      vi.mocked(createGenerateNodeJob).mockRejectedValue(
        Object.assign(new Error('quota'), {
          response: { status: 429, data: { error: { code: 'QUOTA_EXCEEDED', message: 'Le coût estimé dépasse le budget restant.' } } },
        }),
      )
      expect(await generate()).toBe(false)
      expect(createGenerateNodeJob).toHaveBeenCalledTimes(1)
      const { generations, blocked } = useWriteSlotStore.getState()
      expect(Object.keys(generations)).toEqual([])
      expect(blocked[GROUP_KEY]).toContain('Le coût estimé dépasse le budget restant.')
      expect(blocked[writeSlotKey(SCENE, { ...GROUP, outcome: 'critical-failure' })]).toBeUndefined()
    })

    it('création du premier job refusée (500) : les autres ne partent pas, la raison va au groupe', async () => {
      vi.mocked(createGenerateNodeJob).mockRejectedValue(
        Object.assign(new Error('Erreur serveur'), { response: { status: 500, data: { detail: 'Erreur serveur' } } }),
      )
      act(() => {
        useWriteSlotStore.getState().openGraphSlot(GROUP)
        useWriteSlotStore.getState().setInstructions(GROUP_KEY, 'Il trébuche.')
      })
      expect(await generate()).toBe(false)
      expect(createGenerateNodeJob).toHaveBeenCalledTimes(1)
      const { generations, blocked, instructions, graphSlot } = useWriteSlotStore.getState()
      expect(Object.keys(generations)).toEqual([])
      expect(blocked[GROUP_KEY]).toBeTruthy()
      expect(instructions[GROUP_KEY]).toBe('Il trébuche.')
      expect(graphSlot?.target).toMatchObject({ parentNodeId: 'START', choiceIndex: 0, outcome: null })
    })

    it('version « Avant un lot » (10.5) : une par groupe, marquée à la première issue vraiment posée', async () => {
      const { saveDialogue } = useGraphStore.getState()
      const marked = () => useGraphStore.getState().pendingVersionOrigins[SCENE]
      const arrive = async (rank: number, outcome: string) => {
        await act(async () => {
          FakeEventSource.instances[rank].emit({
            type: 'complete',
            cost_usd: 0.01,
            result: {
              nodes: [{ id: `node-${outcome}`, speaker: 'Grish', line: 'Fait.', choices: [] }],
              suggested_connections: [
                { from: 'test-node-START-choice-0', to: `node-${outcome}`, connection_type: `test-${outcome}` },
              ],
              parent_node_id: 'test-node-START-choice-0',
            },
          })
          await new Promise((resolve) => setTimeout(resolve, 10))
        })
      }
      const present = (id: string) => useGraphStore.getState().nodes.some((node) => node.id === id)
      try {
        await generate()
        // L'issue « échec » est reliée ailleurs pendant l'enregistrement de ce qui attendait.
        useGraphStore.setState({
          pendingVersionOrigins: {},
          hasUnsavedChanges: true,
          saveDialogue: vi.fn(async () => {
            useGraphStore.setState((state) => ({
              hasUnsavedChanges: false,
              nodes: state.nodes.map((node) =>
                node.id === 'START'
                  ? {
                      ...node,
                      data: {
                        ...node.data,
                        choices: node.data.choices.map((choice: object, index: number) =>
                          index === 0 ? { ...choice, testFailureNode: 'node-ok' } : choice,
                        ),
                      },
                    }
                  : node,
              ),
            }))
            return {} as never
          }),
        })
        await arrive(1, 'failure')
        expect(present('node-failure')).toBe(false)
        expect(marked()).toBeUndefined()

        await arrive(2, 'success')
        expect(present('node-success')).toBe(true)
        expect(marked()).toEqual({ origin: 'lot' })

        useGraphStore.setState({ pendingVersionOrigins: {} })
        await arrive(0, 'critical-failure')
        expect(present('node-critical-failure')).toBe(true)
        expect(marked()).toBeUndefined()
      } finally {
        useGraphStore.setState({ saveDialogue, pendingVersionOrigins: {} })
      }
    })

    it('toutes les issues écrites : rien ne part', async () => {
      await load({
        ...TESTED_DOC,
        nodes: [
          {
            ...TESTED_DOC.nodes[0],
            choices: [
              {
                choiceId: 'c-t',
                text: 'Forcez.',
                test: 'Force+Athlétisme:8',
                testCriticalFailureNode: 'node-ok',
                testFailureNode: 'node-ok',
                testSuccessNode: 'node-ok',
                testCriticalSuccessNode: 'node-ok',
              },
            ],
          },
          TESTED_DOC.nodes[1],
        ],
      })
      expect(isGroupTarget(nodes(), GROUP)).toBe(true)
      expect(await generate()).toBe(false)
      expect(createGenerateNodeJob).not.toHaveBeenCalled()
    })
  })

  describe('première cible ouverte (« Générer nœud », CTRL+G, menu de la carte)', () => {
    const doc = (choices: unknown[], extra: Record<string, unknown> = {}) => ({
      schemaVersion: '1.1.0',
      nodes: [{ id: 'START', speaker: 'Grish', line: 'Bonjour.', choices, ...extra }, { id: 'node-ok', speaker: 'Grish', line: 'x' }],
    })

    it('réponse sans suite d’abord, même après une réponse testée', async () => {
      await load(doc([{ choiceId: 'a', text: 'A', test: 'Force:8' }, { choiceId: 'b', text: 'B', targetNode: 'node-ok' }, { choiceId: 'c', text: 'C' }]))
      expect(firstOpenTarget(nodes(), 'START')).toMatchObject({ choiceIndex: 2, outcome: null })
    })

    it('sinon une issue vide : le groupe si aucune n’est écrite, la première vide sinon', async () => {
      await load(doc([{ choiceId: 'a', text: 'A', test: 'Force:8' }]))
      expect(firstOpenTarget(nodes(), 'START')).toMatchObject({ choiceIndex: 0, outcome: null })
      await load(doc([{ choiceId: 'a', text: 'A', test: 'Force:8', testCriticalFailureNode: 'node-ok' }]))
      expect(firstOpenTarget(nodes(), 'START')).toMatchObject({ choiceIndex: 0, outcome: 'failure' })
    })

    it('sinon la SUITE d’une réplique sans réponse ; fin voulue et tout écrit : rien', async () => {
      await load(doc([]))
      expect(firstOpenTarget(nodes(), 'START')).toMatchObject({ choiceIndex: null, outcome: null })
      await load(doc([], { nextNode: 'node-ok' }))
      expect(firstOpenTarget(nodes(), 'START')).toBeNull()
      await load(doc([{ choiceId: 'a', text: 'A', targetNode: 'END', intendedEnd: true }]))
      expect(firstOpenTarget(nodes(), 'START')).toBeNull()
    })
  })

  describe('reprise après un rechargement', () => {
    const KEY = writeSlotKey(SCENE, { ...GROUP, outcome: 'failure' })

    async function reload() {
      const kept = sessionStorage.getItem(JOBS_STORAGE_KEY)
      act(() => useWriteSlotStore.getState().reset())
      if (kept) sessionStorage.setItem(JOBS_STORAGE_KEY, kept)
      FakeEventSource.instances = []
      await load()
      act(() => useWriteSlotStore.getState().resumeJobs(SCENE))
    }

    it('job en cours gardé pour la session, retiré quand il s’arrête', async () => {
      await generate({ ...GROUP, outcome: 'failure' })
      expect(persisted()[KEY]).toMatchObject({ jobId: 'job-1', streamUrl: '/jobs/job-1/stream' })
      act(() => FakeEventSource.instances[0].emit({ type: 'error', message: 'Boum', code: 'internal' }))
      expect(persisted()[KEY]).toBeUndefined()
    })

    it('F5 pendant l’écriture : flux rouvert, brouillon reçu à nouveau dans le même emplacement', async () => {
      await generate({ ...GROUP, outcome: 'failure' })
      await reload()
      expect(FakeEventSource.instances.map((source) => source.url)).toEqual(['/jobs/job-1/stream'])
      expect(useWriteSlotStore.getState().generations[KEY]).toMatchObject({ status: 'streaming', jobId: 'job-1', resumed: true })
      act(() => FakeEventSource.instances[0].emit({ type: 'draft', draft: { title: '', line: 'Il glisse.', choices: [] } }))
      expect(useWriteSlotStore.getState().generations[KEY].draft.line).toBe('Il glisse.')
      expect(createGenerateNodeJob).toHaveBeenCalledTimes(1)
    })

    it('F5 puis résultat : la réplique est posée sur son issue et l’arrivée est comptée', async () => {
      await generate({ ...GROUP, outcome: 'failure' })
      await reload()
      const before = useWriteSlotStore.getState().arrivals
      await act(async () => {
        FakeEventSource.instances[0].emit({
          type: 'complete',
          cost_usd: 0.01,
          result: {
            nodes: [{ id: 'node-f', speaker: 'Grish', line: 'Raté.', choices: [] }],
            suggested_connections: [{ from: 'test-node-START-choice-0', to: 'node-f', connection_type: 'test-failure' }],
            parent_node_id: 'test-node-START-choice-0',
          },
        })
      })
      await vi.waitFor(() => expect(useWriteSlotStore.getState().generations[KEY]).toBeUndefined())
      const choice = (useGraphStore.getState().nodes.find((n) => n.id === 'START')?.data?.choices as Array<Record<string, unknown>>)[0]
      expect(choice.testFailureNode).toBe('node-f')
      expect(useWriteSlotStore.getState().arrivals).toBe(before + 1)
      expect(persisted()[KEY]).toBeUndefined()
    })

    it('job introuvable au retour : clé oubliée sans bruit', async () => {
      await generate({ ...GROUP, outcome: 'failure' })
      await reload()
      act(() => FakeEventSource.instances[0].emit({ type: 'error', message: 'Job introuvable', code: 'not_found' }))
      expect(useWriteSlotStore.getState().generations[KEY]).toBeUndefined()
      expect(persisted()[KEY]).toBeUndefined()
    })

    it('flux fermé avant tout message : job gardé, coupure dite (20.29) ; autre dialogue ouvert : rien ne reprend', async () => {
      await generate({ ...GROUP, outcome: 'failure' })
      await reload()
      const source = FakeEventSource.instances[0]
      act(() => {
        source.readyState = FakeEventSource.CLOSED
        source.onerror?.()
      })
      expect(useWriteSlotStore.getState().generations[KEY]).toMatchObject({ status: 'error', error: { code: 'network' } })
      expect(persisted()[KEY]).toMatchObject({ jobId: 'job-1' })

      await generate({ ...GROUP, outcome: 'success' })
      const kept = sessionStorage.getItem(JOBS_STORAGE_KEY)
      act(() => useWriteSlotStore.getState().reset())
      if (kept) sessionStorage.setItem(JOBS_STORAGE_KEY, kept)
      FakeEventSource.instances = []
      await load(TESTED_DOC, 'autre')
      act(() => useWriteSlotStore.getState().resumeJobs('autre'))
      expect(FakeEventSource.instances).toEqual([])
      expect(persisted()[writeSlotKey(SCENE, { ...GROUP, outcome: 'success' })]).toBeDefined()
    })
  })
})
