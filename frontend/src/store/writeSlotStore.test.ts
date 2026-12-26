/**
 * Emplacement à écrire (story 20.11 lot B) : matrice de la spec côté store — un job par
 * emplacement, brouillon coalescé à l'image, résultat posé et relié par le front, interruption,
 * erreur, budget, sans trace, dialogue fermé. Client API espionné, flux SSE simulé : aucun appel LLM.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from '@testing-library/react'
import { useGraphStore } from './graphStore'
import {
  CONNECTION_LOST_MESSAGE,
  WRITE_SLOT_RECONNECT_GRACE_MS,
  useWriteSlotStore,
  writeSlotKey,
  generatedKey,
  type WriteSlotTarget,
} from './writeSlotStore'
import { useGraphViewStore } from './graphViewStore'
import { useReceivedTextsStore } from './receivedTexts'
import { cancelGenerateNodeJob, createGenerateNodeJob } from '../api/graphGenerationJobs'
import { getBudget } from '../api/costs'
import { GRAPH_DEFAULT_REPLY_INSTRUCTION } from '../utils/sceneSheet'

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

let frames: Array<() => void> = []
function flushFrames() {
  const pending = frames
  frames = []
  act(() => pending.forEach((callback) => callback()))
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
const KEY = writeSlotKey(SCENE, TARGET)
const RESULT = {
  node: { id: 'gen-1', speaker: 'Grish', line: 'Je pars donc.', choices: [{ choiceId: 'g0', text: 'Adieu.' }] },
  suggested_connections: [{ from: 'START', to: 'gen-1', via_choice_index: 1, connection_type: 'choice' }],
  parent_node_id: 'START',
}

async function load(doc: unknown = DOC, id = SCENE) {
  await act(async () => {
    await useGraphStore.getState().loadDialogueFromRawJson(JSON.stringify(doc), id)
  })
}

const slot = () => useWriteSlotStore.getState().generations[KEY]
const source = () => FakeEventSource.instances[FakeEventSource.instances.length - 1]
const startNode = () => useGraphStore.getState().nodes.find((n) => n.id === 'START')
const choiceTarget = (index: number) =>
  (startNode()?.data?.choices as Array<{ targetNode?: string }>)[index]?.targetNode

async function generate(target = TARGET) {
  await act(async () => {
    await useWriteSlotStore.getState().generate(target, { expectedTokens: 4000 })
  })
}

const realApply = useGraphStore.getState().applyGenerateNodeResponse

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

const TESTED_DOC = {
  schemaVersion: '1.1.0',
  nodes: [
    {
      id: 'START',
      speaker: 'Grish',
      line: 'Bonjour.',
      choices: [{ choiceId: 'c-t', text: 'Forcez.', test: 'Force+Athlétisme:8' }],
    },
  ],
}

describe('writeSlotStore (story 20.11 lot B)', () => {
  beforeEach(async () => {
    localStorage.clear()
    useReceivedTextsStore.getState().reload()
    FakeEventSource.instances = []
    frames = []
    vi.stubGlobal('EventSource', FakeEventSource)
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => {
      frames.push(callback)
      return frames.length
    })
    vi.stubGlobal('cancelAnimationFrame', () => {})
    vi.mocked(createGenerateNodeJob).mockReset()
    vi.mocked(createGenerateNodeJob).mockResolvedValue({ job_id: 'job-1', stream_url: '/jobs/job-1/stream', status: 'running' })
    vi.mocked(cancelGenerateNodeJob).mockReset()
    useWriteSlotStore.getState().reset()
    useGraphStore.getState().resetGraph()
    await load()
  })

  afterEach(() => {
    vi.useRealTimers()
    useGraphStore.setState({ applyGenerateNodeResponse: realApply })
    useWriteSlotStore.getState().reset()
    vi.unstubAllGlobals()
  })

  it('double CTRL+↵ : un seul job, état posé avant tout await, consigne vide = consigne par défaut', async () => {
    let first: Promise<boolean> | undefined
    let second: Promise<boolean> | undefined
    await act(async () => {
      first = useWriteSlotStore.getState().generate(TARGET)
      second = useWriteSlotStore.getState().generate(TARGET)
      await Promise.all([first, second])
    })
    expect(await first).toBe(true)
    expect(await second).toBe(false)
    expect(createGenerateNodeJob).toHaveBeenCalledTimes(1)
    const request = vi.mocked(createGenerateNodeJob).mock.calls[0][0]
    expect(request.target_choice_index).toBe(1)
    expect(request.user_instructions).toContain(GRAPH_DEFAULT_REPLY_INSTRUCTION)
    expect(slot().status).toBe('streaming')
    expect(source().url).toBe('/jobs/job-1/stream')
  })

  it('brouillon et trace : un seul set par image, instantané remplacé, trace cumulée', async () => {
    await generate()
    let sets = 0
    const unsubscribe = useWriteSlotStore.subscribe(() => {
      sets += 1
    })
    source().emit({ type: 'draft', draft: { title: '', line: 'Je', choices: [] }, cost_engaged_usd: 0.001, received_tokens: 3 })
    source().emit({ type: 'trace', delta: 'Il hésite. ', received_tokens: 6 })
    source().emit({ type: 'draft', draft: { title: '', line: 'Je pars', choices: [] }, cost_engaged_usd: 0.002, received_tokens: 9 })
    expect(sets).toBe(0)
    flushFrames()
    unsubscribe()
    expect(sets).toBe(1)
    expect(slot()).toMatchObject({ draft: { line: 'Je pars' }, trace: 'Il hésite. ', costEngagedUsd: 0.002, receivedTokens: 9 })
  })

  it('prompt parti : son coût s’affiche avant tout texte, même d’un modèle qui répond d’un bloc', async () => {
    await generate()
    act(() => source().emit({ type: 'sent', cost_engaged_usd: 0.004, received_tokens: 0 }))
    expect(slot()).toMatchObject({ status: 'streaming', costEngagedUsd: 0.004, receivedTokens: 0, trace: '' })
  })

  it('complete : réplique posée par le front, reliée à la réponse, À VALIDER, teinte et coût gardés', async () => {
    useWriteSlotStore.getState().setInstructions(KEY, 'Il refuse.')
    await generate()
    expect(vi.mocked(createGenerateNodeJob).mock.calls[0][0].user_instructions).toContain('Il refuse.')
    await act(async () => {
      source().emit({ type: 'complete', result: RESULT, cost_usd: 0.02, received_tokens: 120 })
    })
    await vi.waitFor(() => expect(slot()).toBeUndefined())
    expect(choiceTarget(1)).toBe('gen-1')
    expect(useGraphStore.getState().nodes.find((n) => n.id === 'gen-1')?.data?.status).toBe('pending')
    const provenance = useWriteSlotStore.getState().generated[generatedKey(SCENE, 'gen-1')]
    expect(provenance).toMatchObject({ line: 'Je pars donc.', costUsd: 0.02 })
    expect(Object.values(provenance.choices)).toEqual(['Adieu.'])
    expect(useWriteSlotStore.getState().instructions[KEY]).toBeUndefined()
  })

  it('via_choice_index null sur une suite directe : aucune arête de choix fantôme', async () => {
    const leaf = { schemaVersion: '1.1.0', nodes: [{ id: 'START', speaker: 'Grish', line: 'Seul.' }] }
    await load(leaf)
    const target = { parentNodeId: 'START', choiceIndex: null, outcome: null, speaker: 'Grish' }
    await generate(target)
    await act(async () => {
      source().emit({
        type: 'complete',
        cost_usd: 0.01,
        result: {
          node: { id: 'gen-2', speaker: 'Grish', line: 'Suite.', choices: [] },
          suggested_connections: [{ from: 'START', to: 'gen-2', via_choice_index: null, connection_type: 'nextNode' }],
          parent_node_id: 'START',
        },
      })
    })
    await vi.waitFor(() => expect(startNode()?.data?.nextNode).toBe('gen-2'))
    expect(startNode()?.data?.choices ?? []).toEqual([])
  })

  it('Interrompre : cancel, texte et coût engagé gardés ; Garder crée la réplique reliée, À VALIDER', async () => {
    await generate()
    source().emit({ type: 'draft', draft: { title: '', line: 'Je pars', choices: ['Adieu.'] }, cost_engaged_usd: 0.004 })
    flushFrames()
    vi.mocked(cancelGenerateNodeJob).mockResolvedValue({
      success: true,
      draft: { title: '', line: 'Je pars sans', choices: ['Adieu.'] },
      cost_engaged_usd: 0.005,
    })
    await act(async () => {
      await useWriteSlotStore.getState().interrupt(KEY)
    })
    expect(cancelGenerateNodeJob).toHaveBeenCalledWith('job-1')
    expect(slot()).toMatchObject({ status: 'interrupted', draft: { line: 'Je pars sans' }, costEngagedUsd: 0.005 })
    let id: string | null = null
    await act(async () => {
      id = await useWriteSlotStore.getState().keepWritten(KEY)
    })
    expect(id).not.toBeNull()
    expect(choiceTarget(1)).toBe(id)
    const created = useGraphStore.getState().nodes.find((n) => n.id === id)
    expect(created?.data).toMatchObject({ line: 'Je pars sans', status: 'pending', speaker: 'Grish' })
    expect((created?.data?.choices as Array<{ text: string }>).map((c) => c.text)).toEqual(['Adieu.'])
    expect(slot()).toBeUndefined()
  })

  it('appel déjà fini à l’interruption (success false) : le complete qui suit s’applique', async () => {
    await generate()
    vi.mocked(cancelGenerateNodeJob).mockResolvedValue({ success: false, draft: { title: '', line: '', choices: [] }, cost_engaged_usd: 0.02 })
    await act(async () => {
      await useWriteSlotStore.getState().interrupt(KEY)
    })
    expect(slot().status).toBe('streaming')
    await act(async () => {
      source().emit({ type: 'complete', result: RESULT, cost_usd: 0.02 })
    })
    await vi.waitFor(() => expect(choiceTarget(1)).toBe('gen-1'))
  })

  it('erreur (délai) : texte et coût gardés, raison ; Réessayer relance un job', async () => {
    await generate()
    act(() => {
      source().emit({
        type: 'error',
        code: 'timeout',
        message: "Le modèle n'a pas répondu à temps.",
        draft: { title: '', line: 'Je pa', choices: [] },
        cost_engaged_usd: 0.003,
        received_tokens: 40,
      })
    })
    expect(slot()).toMatchObject({ status: 'error', draft: { line: 'Je pa' }, error: { code: 'timeout' } })
    expect(source().readyState).toBe(FakeEventSource.CLOSED)
    vi.mocked(createGenerateNodeJob).mockResolvedValue({ job_id: 'job-2', stream_url: '/jobs/job-2/stream', status: 'running' })
    await act(async () => {
      await useWriteSlotStore.getState().retry(KEY)
    })
    expect(createGenerateNodeJob).toHaveBeenCalledTimes(2)
    expect(slot()).toMatchObject({ status: 'streaming', jobId: 'job-2', draft: { line: '' } })
  })

  it('budget : 429 au POST, plafond atteint dit en place, plus aucun job', async () => {
    vi.mocked(createGenerateNodeJob).mockRejectedValue(
      Object.assign(new Error('quota'), { response: { status: 429, data: { error: { code: 'QUOTA_EXCEEDED', message: 'Budget atteint' } } } }),
    )
    vi.mocked(getBudget).mockResolvedValueOnce({ quota: 20, amount: 20, percentage: 100, remaining: 0 })
    await generate()
    expect(slot()).toBeUndefined()
    expect(useWriteSlotStore.getState().reachedBudget).toMatchObject({ quota: 20 })
    expect(await useWriteSlotStore.getState().generate(TARGET)).toBe(false)
    expect(createGenerateNodeJob).toHaveBeenCalledTimes(1)
  })

  it('sans trace : la trace reste vide', async () => {
    await generate()
    source().emit({ type: 'draft', draft: { title: '', line: 'Je', choices: [] } })
    flushFrames()
    expect(slot().trace).toBe('')
  })

  it('dialogue fermé avant la fin : le résultat attend dans l’emplacement ; Garder le pose à la réouverture', async () => {
    await generate()
    await load({ schemaVersion: '1.1.0', nodes: [{ id: 'START', speaker: 'Autre', line: 'Ailleurs.' }] }, 'autre')
    await act(async () => {
      source().emit({ type: 'complete', result: RESULT, cost_usd: 0.02 })
    })
    await vi.waitFor(() => expect(slot()?.status).toBe('ready'))
    expect(useGraphStore.getState().nodes.some((n) => n.id === 'gen-1')).toBe(false)
    await load()
    await act(async () => {
      await useWriteSlotStore.getState().keepWritten(KEY)
    })
    expect(choiceTarget(1)).toBe('gen-1')
    expect(slot()).toBeUndefined()
  })

  it('Retirer pendant l’écriture : le job est annulé, l’emplacement revient au repos', async () => {
    await generate()
    vi.mocked(cancelGenerateNodeJob).mockResolvedValue({ success: true, draft: { title: '', line: '', choices: [] }, cost_engaged_usd: 0 })
    act(() => useWriteSlotStore.getState().discard(KEY))
    expect(cancelGenerateNodeJob).toHaveBeenCalledWith('job-1')
    expect(slot()).toBeUndefined()
    expect(source().readyState).toBe(FakeEventSource.CLOSED)
  })

  describe('interrompre ou retirer avant le job', () => {
    it('interrompu pendant la préparation de la requête : aucun POST', async () => {
      let run: Promise<boolean> | undefined
      await act(async () => {
        run = useWriteSlotStore.getState().generate(TARGET)
        await useWriteSlotStore.getState().interrupt(KEY)
        await run
      })
      expect(createGenerateNodeJob).not.toHaveBeenCalled()
      expect(slot().status).toBe('interrupted')
    })

    it('interrompu pendant le POST : le job créé est annulé, aucun flux ouvert', async () => {
      const job = deferred<{ job_id: string; stream_url: string; status: string }>()
      vi.mocked(createGenerateNodeJob).mockReturnValue(job.promise)
      vi.mocked(cancelGenerateNodeJob).mockResolvedValue({ success: true, draft: { title: '', line: '', choices: [] }, cost_engaged_usd: 0 })
      let run: Promise<boolean> | undefined
      act(() => {
        run = useWriteSlotStore.getState().generate(TARGET)
      })
      await vi.waitFor(() => expect(createGenerateNodeJob).toHaveBeenCalledTimes(1))
      await act(async () => {
        await useWriteSlotStore.getState().interrupt(KEY)
        job.resolve({ job_id: 'job-1', stream_url: '/jobs/job-1/stream', status: 'running' })
        await run
      })
      expect(cancelGenerateNodeJob).toHaveBeenCalledWith('job-1')
      expect(FakeEventSource.instances).toHaveLength(0)
    })

    it('retiré pendant le POST : le job créé est annulé, aucun flux ouvert', async () => {
      const job = deferred<{ job_id: string; stream_url: string; status: string }>()
      vi.mocked(createGenerateNodeJob).mockReturnValue(job.promise)
      vi.mocked(cancelGenerateNodeJob).mockResolvedValue({ success: true, draft: { title: '', line: '', choices: [] }, cost_engaged_usd: 0 })
      let run: Promise<boolean> | undefined
      act(() => {
        run = useWriteSlotStore.getState().generate(TARGET)
      })
      await vi.waitFor(() => expect(createGenerateNodeJob).toHaveBeenCalledTimes(1))
      await act(async () => {
        useWriteSlotStore.getState().discard(KEY)
        job.resolve({ job_id: 'job-1', stream_url: '/jobs/job-1/stream', status: 'running' })
        await run
      })
      expect(cancelGenerateNodeJob).toHaveBeenCalledWith('job-1')
      expect(FakeEventSource.instances).toHaveLength(0)
      expect(slot()).toBeUndefined()
    })
  })

  describe('connexion perdue', () => {
    it('flux fermé par le navigateur : échec « network »', async () => {
      await generate()
      act(() => {
        source().readyState = FakeEventSource.CLOSED
        source().onerror?.()
      })
      expect(slot()).toMatchObject({ status: 'error', error: { code: 'network', message: CONNECTION_LOST_MESSAGE } })
    })

    it('reconnexion qui ne revient pas dans le délai de grâce : échec « network »', async () => {
      await generate()
      vi.useFakeTimers()
      act(() => source().onerror?.())
      expect(slot().status).toBe('streaming')
      act(() => {
        vi.advanceTimersByTime(WRITE_SLOT_RECONNECT_GRACE_MS + 1)
      })
      expect(slot()).toMatchObject({ status: 'error', error: { code: 'network' } })
    })
  })

  describe('issue d’un test', () => {
    const outcomeTarget: WriteSlotTarget = { parentNodeId: 'START', choiceIndex: 0, outcome: 'failure', speaker: 'Grish' }
    const outcomeKey = writeSlotKey(SCENE, outcomeTarget)

    it('la requête vise l’issue ; Garder pose la suite sur testFailureNode, pas sur targetNode', async () => {
      await load(TESTED_DOC)
      await generate(outcomeTarget)
      expect(vi.mocked(createGenerateNodeJob).mock.calls[0][0]).toMatchObject({ target_choice_index: 0, target_outcome: 'failure' })
      source().emit({ type: 'draft', draft: { title: '', line: 'Il glisse.', choices: [] } })
      flushFrames()
      vi.mocked(cancelGenerateNodeJob).mockResolvedValue({ success: true, draft: { title: '', line: 'Il glisse.', choices: [] }, cost_engaged_usd: 0.001 })
      await act(async () => {
        await useWriteSlotStore.getState().interrupt(outcomeKey)
      })
      let id: string | null = null
      await act(async () => {
        id = await useWriteSlotStore.getState().keepWritten(outcomeKey)
      })
      expect(id).not.toBeNull()
      const choice = (startNode()?.data?.choices as Array<Record<string, unknown>>)[0]
      expect(choice.testFailureNode).toBe(id)
      expect([undefined, null, 'END']).toContain(choice.targetNode)
    })
  })

  it('ouvert dans le Graphe : après complete, emplacement refermé et vue posée sur la carte reçue', async () => {
    useGraphViewStore.setState({ focusQueue: [] })
    act(() => useWriteSlotStore.getState().openGraphSlot(TARGET))
    expect(useWriteSlotStore.getState().graphSlot).not.toBeNull()
    await generate()
    await act(async () => {
      source().emit({ type: 'complete', result: RESULT, cost_usd: 0.02 })
    })
    await vi.waitFor(() => expect(useWriteSlotStore.getState().graphSlot).toBeNull())
    expect(useGraphViewStore.getState().focusQueue).toContain('gen-1')
  })

  it('429 sous le plafond : le message du serveur s’affiche sur cet emplacement, pas de plafond atteint', async () => {
    vi.mocked(createGenerateNodeJob).mockRejectedValue(
      Object.assign(new Error('quota'), {
        response: { status: 429, data: { error: { code: 'QUOTA_EXCEEDED', message: 'Le coût estimé dépasse le budget restant.' } } },
      }),
    )
    await generate()
    expect(slot()).toBeUndefined()
    expect(useWriteSlotStore.getState().blocked[KEY]).toContain('Le coût estimé dépasse le budget restant.')
    expect(useWriteSlotStore.getState().reachedBudget).toBeNull()
  })

  describe('Garder et résultats non posés', () => {
    it('Garder sans texte reçu (interrompu avant tout brouillon) : aucune carte vide', async () => {
      await act(async () => {
        const run = useWriteSlotStore.getState().generate(TARGET)
        await useWriteSlotStore.getState().interrupt(KEY)
        await run
      })
      const before = useGraphStore.getState().nodes.length
      let id: string | null = 'x'
      await act(async () => {
        id = await useWriteSlotStore.getState().keepWritten(KEY)
      })
      expect(id).toBeNull()
      expect(useGraphStore.getState().nodes).toHaveLength(before)
      expect(choiceTarget(1)).toBe('END')
    })

    it('Garder : les réponses reçues vides ne deviennent pas des réponses', async () => {
      await generate()
      vi.mocked(cancelGenerateNodeJob).mockResolvedValue({
        success: true,
        draft: { title: '', line: 'Je pars.', choices: ['', '  ', 'Adieu.'] },
        cost_engaged_usd: 0.002,
      })
      await act(async () => {
        await useWriteSlotStore.getState().interrupt(KEY)
      })
      let id: string | null = null
      await act(async () => {
        id = await useWriteSlotStore.getState().keepWritten(KEY)
      })
      const created = useGraphStore.getState().nodes.find((n) => n.id === id)
      expect((created?.data?.choices as Array<{ text: string }>).map((c) => c.text)).toEqual(['Adieu.'])
    })

    it('complete qu’on ne peut pas poser (réplique de départ supprimée) : texte gardé sans place', async () => {
      await generate()
      useGraphStore.setState({ applyGenerateNodeResponse: vi.fn().mockRejectedValue(new Error('Nœud parent introuvable')) })
      await act(async () => {
        source().emit({ type: 'complete', result: RESULT, cost_usd: 0.02 })
      })
      await vi.waitFor(() => expect(slot()).toBeUndefined())
      expect(useReceivedTextsStore.getState().texts).toMatchObject([{ reason: 'request', line: 'Je pars donc.' }])
    })

    it('Garder un résultat en attente qu’on ne peut plus poser : texte gardé sans place', async () => {
      await generate()
      await load({ schemaVersion: '1.1.0', nodes: [{ id: 'START', speaker: 'Autre', line: 'Ailleurs.' }] }, 'autre')
      await act(async () => {
        source().emit({ type: 'complete', result: RESULT, cost_usd: 0.02 })
      })
      await vi.waitFor(() => expect(slot()?.status).toBe('ready'))
      await load()
      useGraphStore.setState({ applyGenerateNodeResponse: vi.fn().mockRejectedValue(new Error('Nœud parent introuvable')) })
      let id: string | null = 'x'
      await act(async () => {
        id = await useWriteSlotStore.getState().keepWritten(KEY)
      })
      expect(id).toBeNull()
      expect(slot()).toBeUndefined()
      expect(useReceivedTextsStore.getState().texts).toMatchObject([{ reason: 'request', line: 'Je pars donc.' }])
    })

    it('POST d’annulation en échec mais serveur arrêté : le « cancelled » qui suit est pris', async () => {
      await generate()
      vi.mocked(cancelGenerateNodeJob).mockRejectedValue(new Error('réseau'))
      await act(async () => {
        await useWriteSlotStore.getState().interrupt(KEY)
      })
      expect(slot().status).toBe('streaming')
      act(() => {
        source().emit({ type: 'cancelled', draft: { title: '', line: 'Je pa', choices: [] }, cost_engaged_usd: 0.003 })
      })
      expect(slot()).toMatchObject({ status: 'interrupted', draft: { line: 'Je pa' }, costEngagedUsd: 0.003 })
    })
  })

  describe('réponse visée qui bouge pendant l’écriture', () => {
    const complete = async () => {
      await act(async () => {
        source().emit({ type: 'complete', result: RESULT, cost_usd: 0.02, call_id: 'call-1' })
      })
    }

    it('réponse d’avant retirée : l’index glisse, la réplique se relie à la même réponse', async () => {
      await generate()
      act(() => useGraphStore.getState().removeChoice('START', 'c-a'))
      await complete()
      await vi.waitFor(() => expect(slot()).toBeUndefined())
      const choices = startNode()?.data?.choices as Array<{ choiceId: string; targetNode?: string }>
      expect(choices.map((c) => c.choiceId)).toEqual(['c-b'])
      expect(choices[0].targetNode).toBe('gen-1')
    })

    it('réponse visée reliée ailleurs : rien n’est posé, le texte est gardé sans place', async () => {
      await generate()
      act(() => {
        useGraphStore.getState().addNode({
          id: 'other',
          type: 'dialogueNode',
          position: { x: 0, y: 400 },
          data: { id: 'other', speaker: 'Grish', line: 'Ailleurs.', choices: [] },
        })
        useGraphStore.getState().connectNodes('START', 'other', 1, 'choice')
      })
      expect(choiceTarget(1)).toBe('other')
      await complete()
      await vi.waitFor(() => expect(slot()).toBeUndefined())
      expect(useReceivedTextsStore.getState().texts).toMatchObject([{ reason: 'target', line: 'Je pars donc.' }])
      expect(choiceTarget(1)).toBe('other')
      expect(useGraphStore.getState().nodes.some((n) => n.id === 'gen-1')).toBe(false)
    })

    it('réponse visée retirée : rien n’est posé, le texte est gardé sans place', async () => {
      await generate()
      act(() => useGraphStore.getState().removeChoice('START', 'c-b'))
      await complete()
      await vi.waitFor(() => expect(slot()).toBeUndefined())
      expect(useReceivedTextsStore.getState().texts).toMatchObject([{ reason: 'target', line: 'Je pars donc.' }])
      expect(useGraphStore.getState().nodes.some((n) => n.id === 'gen-1')).toBe(false)
    })
  })
})
