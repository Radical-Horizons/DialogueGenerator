/**
 * Vie d'un job payé, côté store : « Garder ce qui est écrit » pendant l'écriture, issue d'un groupe
 * refusée seule, résultat de groupe gardé après coup, coupure rattrapée par le navigateur.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from '@testing-library/react'
import { useAnnouncerStore } from './announcerStore'
import { useGraphStore } from './graphStore'
import { useReceivedTextsStore } from './receivedTexts'
import { useWriteSlotStore } from './writeSlotStore'
import { WRITE_SLOT_RECONNECT_GRACE_MS } from './writeSlot/jobStream'
import { writeSlotKey, type WriteSlotTarget } from './writeSlot/model'
import { cancelGenerateNodeJob, createGenerateNodeJob } from '../api/graphGenerationJobs'
import { FakeEventSource, lastStream } from '../testFixtures/generationJobs'
import { noteGraphEditorMounted, noteGraphEditorUnmounted } from './utils/dialogueOrigin'
import { readPersistedResults } from './writeSlot/persistence'
import { loadScene } from '../testFixtures/loadScene'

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
  getLayout: vi.fn(),
  putDocument: vi.fn().mockResolvedValue({ revision: 2 }),
  putLayout: vi.fn().mockResolvedValue({ revision: 2 }),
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

const SCENE = 'forge'
const docWith = (choice: Record<string, unknown>) => ({
  schemaVersion: '1.1.0',
  nodes: [{ id: 'START', speaker: 'Grish', line: 'Bonjour.', choices: [choice] }],
})
const DOC = docWith({ choiceId: 'c-a', text: 'Réparez.', targetNode: 'END' })
const TESTED = docWith({ choiceId: 'c-t', text: 'Forcez.', test: 'Force+Athlétisme:8' })
const TARGET: WriteSlotTarget = { parentNodeId: 'START', choiceIndex: 0, outcome: null, speaker: 'Grish' }
const KEY = writeSlotKey(SCENE, TARGET)
const outcomeKey = (outcome: WriteSlotTarget['outcome']) => writeSlotKey(SCENE, { ...TARGET, outcome })

const graph = () => useGraphStore.getState()
const slots = () => useWriteSlotStore.getState()
const lines = () => graph().nodes.filter((n) => n.type === 'dialogueNode').map((n) => n.data?.line)
const flush = () => act(async () => new Promise<void>((resolve) => setTimeout(resolve, 0)))

const load = (document: object, id = SCENE) => loadScene(document, id)

const generate = () => act(async () => void (await slots().generate(TARGET, { expectedTokens: 4000 })))

const COMPLETE = {
  type: 'complete',
  cost_usd: 0.02,
  result: {
    node: { id: 'gen-1', speaker: 'Grish', line: 'Je pars, voilà.', choices: [] },
    suggested_connections: [{ from: 'START', to: 'gen-1', via_choice_index: 0, connection_type: 'choice' }],
    parent_node_id: 'START',
  },
}

const outcomeResult = (outcome: string) => ({
  type: 'complete',
  cost_usd: 0.01,
  call_id: `call-${outcome}`,
  result: {
    nodes: [{ id: `node-${outcome}`, speaker: 'Grish', line: `Issue ${outcome}.`, choices: [] }],
    node: { id: `node-${outcome}`, speaker: 'Grish', line: `Issue ${outcome}.`, choices: [] },
    suggested_connections: [
      { from: 'test-node-START-choice-0', to: `node-${outcome}`, connection_type: `test-${outcome}` },
    ],
    parent_node_id: 'test-node-START-choice-0',
  },
})

beforeEach(async () => {
  FakeEventSource.instances = []
  localStorage.clear()
  sessionStorage.clear()
  useAnnouncerStore.setState({ announcements: [] })
  useReceivedTextsStore.getState().reload()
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
  slots().reset()
  graph().resetGraph()
  await load(DOC)
})

afterEach(() => {
  vi.useRealTimers()
  slots().reset()
  useGraphStore.setState({ pendingVersionOrigins: {} })
  vi.unstubAllGlobals()
})

describe('« Garder ce qui est écrit » pendant l’écriture', () => {
  const draft = { title: '', line: 'Je pars', choices: ['Adieu.'] }

  it('le job s’arrête et son texte partiel devient la réplique', async () => {
    await generate()
    act(() => lastStream().emit({ type: 'draft', draft, cost_engaged_usd: 0.004 }))
    vi.mocked(cancelGenerateNodeJob).mockResolvedValue({
      success: true,
      draft: { ...draft, line: 'Je pars sans' },
      cost_engaged_usd: 0.005,
    })
    await act(async () => void (await slots().keepWritten(KEY)))
    await flush()
    expect(cancelGenerateNodeJob).toHaveBeenCalledWith('job-1')
    expect(lines()).toEqual(['Bonjour.', 'Je pars sans'])
    expect(slots().generations).toEqual({})
    expect(Object.values(slots().generated)).toMatchObject([{ costUsd: 0.005 }])
  })

  it('appel déjà fini : le texte entier arrive et se pose, une seule fois', async () => {
    await generate()
    act(() => lastStream().emit({ type: 'draft', draft }))
    vi.mocked(cancelGenerateNodeJob).mockResolvedValue({ success: false, draft, cost_engaged_usd: 0.01 })
    await act(async () => void (await slots().keepWritten(KEY)))
    expect(slots().generations[KEY]).toMatchObject({ status: 'streaming', keepOnStop: false })
    await act(async () => {
      lastStream().emit(COMPLETE)
    })
    await flush()
    expect(lines()).toEqual(['Bonjour.', 'Je pars, voilà.'])
  })
})

describe('« Garder ce qui est écrit » sur un texte en attente : la réplique seule, sans double aux textes sans place', () => {
  const unplaced = () => useReceivedTextsStore.getState().texts

  it('texte partiel d’une génération interrompue', async () => {
    await generate()
    vi.mocked(cancelGenerateNodeJob).mockResolvedValue({
      success: true,
      draft: { title: '', line: 'Je pars', choices: [] },
      cost_engaged_usd: 0.005,
    })
    await act(async () => void (await slots().interrupt(KEY)))
    await act(async () => void (await slots().keepWritten(KEY)))
    expect(lines()).toEqual(['Bonjour.', 'Je pars'])
    expect(unplaced()).toEqual([])
  })

  it('résultat entier arrivé scène fermée', async () => {
    await generate()
    await load(DOC, 'autre')
    await act(async () => lastStream().emit(COMPLETE))
    await flush()
    await load(DOC)
    await act(async () => void (await slots().keepWritten(KEY)))
    expect(lines()).toEqual(['Bonjour.', 'Je pars, voilà.'])
    expect(unplaced()).toEqual([])
  })
})

describe('texte partiel qui ne peut pas se poser', () => {
  const draft = { title: '', line: 'Je pars', choices: [] }
  const stopped = { success: true, draft, cost_engaged_usd: 0.005 }

  it('scène quittée avant l’arrêt : rien n’enregistrerait la réplique, le texte attend le retour', async () => {
    await generate()
    act(() => lastStream().emit({ type: 'draft', draft }))
    let stop: (response: typeof stopped) => void = () => {}
    vi.mocked(cancelGenerateNodeJob).mockReturnValue(new Promise((resolve) => (stop = resolve)))
    let kept: Promise<unknown> = Promise.resolve()
    act(() => void (kept = slots().keepWritten(KEY)))
    noteGraphEditorUnmounted(graph())
    try {
      await act(async () => {
        stop(stopped)
        await kept
      })
      expect(lines()).toEqual(['Bonjour.'])
      expect(slots().generations[KEY]).toMatchObject({ status: 'interrupted', draft: { line: 'Je pars' } })
      expect(Object.keys(readPersistedResults())).toEqual([KEY])
    } finally {
      noteGraphEditorMounted()
    }
    await act(async () => void (await slots().keepWritten(KEY)))
    expect(lines()).toEqual(['Bonjour.', 'Je pars'])
  })

  it('pose en échec : le texte va aux textes sans place', async () => {
    await generate()
    vi.mocked(cancelGenerateNodeJob).mockResolvedValue(stopped)
    await act(async () => void (await slots().interrupt(KEY)))
    const { createEmptyNode } = graph()
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    useGraphStore.setState({
      createEmptyNode: () => {
        throw new Error('pose refusée')
      },
    })
    try {
      await act(async () => void (await slots().keepWritten(KEY)))
    } finally {
      useGraphStore.setState({ createEmptyNode })
      logged.mockRestore()
    }
    expect(useReceivedTextsStore.getState().texts).toMatchObject([{ reason: 'request', line: 'Je pars', costUsd: 0.005 }])
    expect(slots().generations).toEqual({})
  })
})

describe('« 4 ISSUES »', () => {
  it('une issue refusée (429) après le départ de la première : elle seule le dit, les autres s’écrivent', async () => {
    await load(TESTED)
    const accepted = vi.mocked(createGenerateNodeJob).getMockImplementation()!
    vi.mocked(createGenerateNodeJob).mockImplementation((request) =>
      request.target_outcome === 'success'
        ? Promise.reject(
            Object.assign(new Error('quota'), {
              response: { status: 429, data: { error: { code: 'QUOTA_EXCEEDED', message: 'Budget trop court.' } } },
            }),
          )
        : accepted(request),
    )
    await generate()
    const { generations, blocked } = slots()
    expect(Object.keys(generations).sort()).toEqual(
      [outcomeKey('critical-failure'), outcomeKey('failure'), outcomeKey('critical-success')].sort(),
    )
    expect(Object.values(generations).map((g) => g.status)).toEqual(['streaming', 'streaming', 'streaming'])
    expect(blocked).toEqual({ [outcomeKey('success')]: expect.stringContaining('Budget trop court.') })

    await act(async () => FakeEventSource.instances[1].emit(outcomeResult('failure')))
    await flush()
    expect(lines()).toContain('Issue failure.')
  })

  it('résultats arrivés scène fermée : chacun attend, et le premier gardé marque « Avant un lot »', async () => {
    await load(TESTED)
    await generate()
    await load(DOC, 'autre')
    await act(async () => FakeEventSource.instances[1].emit(outcomeResult('failure')))
    await act(async () => FakeEventSource.instances[2].emit(outcomeResult('success')))
    await flush()
    await load(TESTED)
    expect(slots().generations[outcomeKey('failure')]).toMatchObject({ status: 'ready', draft: { line: 'Issue failure.' } })
    expect(graph().pendingVersionOrigins).toEqual({})

    await act(async () => void (await slots().keepWritten(outcomeKey('failure'))))
    expect(lines()).toContain('Issue failure.')
    expect(graph().pendingVersionOrigins[SCENE]).toEqual({ origin: 'lot' })

    useGraphStore.setState({ pendingVersionOrigins: {} })
    await act(async () => void (await slots().keepWritten(outcomeKey('success'))))
    expect(lines()).toContain('Issue success.')
    expect(graph().pendingVersionOrigins).toEqual({})
  })
})

describe('coupure que le navigateur rattrape', () => {
  it('reconnecté avant le délai de grâce : la génération continue', async () => {
    await generate()
    vi.useFakeTimers()
    act(() => lastStream().cut(FakeEventSource.CONNECTING))
    act(() => void vi.advanceTimersByTime(WRITE_SLOT_RECONNECT_GRACE_MS - 1))
    act(() => lastStream().onopen?.())
    act(() => void vi.advanceTimersByTime(2_000))
    expect(slots().generations[KEY].status).toBe('streaming')
    act(() => lastStream().cut(FakeEventSource.CONNECTING))
    act(() => void vi.advanceTimersByTime(WRITE_SLOT_RECONNECT_GRACE_MS + 1))
    expect(slots().generations[KEY]).toMatchObject({ status: 'error', error: { code: 'network' } })
  })
})

describe('annonces au lecteur d’écran', () => {
  const said = () => useAnnouncerStore.getState().announcements.map(({ message, urgent }) => (urgent ? `! ${message}` : message))

  it('début et fin ; les morceaux reçus ne disent rien', async () => {
    await generate()
    act(() => lastStream().emit({ type: 'draft', draft: { title: '', line: 'Je', choices: [] } }))
    act(() => lastStream().emit({ type: 'draft', draft: { title: '', line: 'Je pars', choices: [] } }))
    expect(said()).toEqual(['Génération en cours'])
    await act(async () => lastStream().emit(COMPLETE))
    await flush()
    expect(lines()).toContain('Je pars, voilà.')
    expect(said()).toEqual(['Génération en cours', 'Réplique générée'])
  })

  it('« 4 ISSUES » : un seul début, une fin par réplique', async () => {
    await load(TESTED)
    await generate()
    expect(createGenerateNodeJob).toHaveBeenCalledTimes(4)
    expect(said()).toEqual(['Génération en cours'])
    await act(async () => FakeEventSource.instances[1].emit(outcomeResult('failure')))
    await flush()
    expect(said()).toEqual(['Génération en cours', 'Réplique générée'])
  })

  it('interrompue : dite une fois, même arrêtée avant la création du job', async () => {
    await generate()
    await act(async () => lastStream().emit({ type: 'cancelled' }))
    expect(said()).toEqual(['Génération en cours', 'Génération interrompue'])

    useAnnouncerStore.setState({ announcements: [] })
    act(() => slots().discard(KEY))
    let create!: (job: { job_id: string; stream_url: string; status: 'running' }) => void
    vi.mocked(createGenerateNodeJob).mockReturnValueOnce(new Promise((resolve) => (create = resolve)))
    const launched = act(async () => {
      void slots().generate(TARGET, { expectedTokens: 4000 })
    })
    await launched
    await act(async () => void (await slots().interrupt(KEY)))
    await act(async () => create({ job_id: 'job-9', stream_url: '/jobs/job-9/stream', status: 'running' }))
    await flush()
    expect(said()).toEqual(['Génération en cours', 'Génération interrompue'])
  })

  it('budget déjà atteint à l’ouverture d’un emplacement : dit une fois, pas à chaque relecture', async () => {
    const { getBudget } = await import('../api/costs')
    vi.mocked(getBudget).mockResolvedValueOnce({ quota: 20, amount: 20, percentage: 100, remaining: 0 } as never)
    await act(async () => slots().refreshBudget())
    vi.mocked(getBudget).mockResolvedValueOnce({ quota: 20, amount: 20, percentage: 100, remaining: 0 } as never)
    await act(async () => slots().refreshBudget())
    expect(said()).toEqual(['Budget mensuel atteint'])
  })

  it('réessai d’un job que le serveur a oublié : la nouvelle génération ne redit pas son début', async () => {
    vi.useFakeTimers()
    await generate()
    act(() => lastStream().cut(FakeEventSource.CONNECTING))
    act(() => void vi.advanceTimersByTime(WRITE_SLOT_RECONNECT_GRACE_MS + 1))
    vi.useRealTimers()
    useAnnouncerStore.setState({ announcements: [] })
    await act(async () => void (await slots().retry(KEY)))
    await act(async () => lastStream().emit({ type: 'error', message: 'Job introuvable', code: 'not_found' }))
    await flush()
    expect(createGenerateNodeJob).toHaveBeenCalledTimes(2)
    expect(said()).toEqual(['Génération en cours'])
    // La garde ne vaut que pour cette relance.
    await act(async () => lastStream().emit({ type: 'cancelled' }))
    act(() => slots().discard(KEY))
    useAnnouncerStore.setState({ announcements: [] })
    await generate()
    expect(said()).toEqual(['Génération en cours'])
  })

  it('échec : la raison, tout de suite', async () => {
    await generate()
    await act(async () => lastStream().emit({ type: 'error', code: 'api_error', message: 'Refus du fournisseur.' }))
    expect(said()).toEqual(['Génération en cours', '! Échec de la génération : Refus du fournisseur.'])
  })

  it('seconde demande pendant la première : ni appel, ni annonce', async () => {
    await generate()
    useAnnouncerStore.setState({ announcements: [] })
    await generate()
    expect(createGenerateNodeJob).toHaveBeenCalledTimes(1)
    expect(said()).toEqual([])
  })
})
