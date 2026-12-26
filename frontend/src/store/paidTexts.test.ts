/**
 * Aucun texte payé perdu (story 20.29) : résultat fini scène fermée, texte sans place, options,
 * lot et génération isolée, lot et changement de scène. Clients API espionnés, flux SSE simulé.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from '@testing-library/react'
import { useGraphStore } from './graphStore'
import { useDrawerStore } from './drawerStore'
import { useSceneLotStore } from './sceneLotStore'
import { useEditJournalStore } from './editJournalStore'
import { RECEIVED_TEXTS_STORAGE_KEY, useReceivedTextsStore } from './receivedTexts'
import { generatedKey, useWriteSlotStore, variantKey, writeSlotKey, type WriteSlotTarget } from './writeSlotStore'
import { createGenerateNodeJob } from '../api/graphGenerationJobs'
import { getEditJournal } from '../api/editJournal'
import { rejectNode as rejectNodeApi } from '../api/graph'
import {
  acknowledgeSceneLotResults,
  cancelSceneLot,
  getSceneLotForDialogue,
  previewSceneLot,
  startSceneLot,
  type SceneLotJob,
  type SceneLotPreviewResponse,
} from '../api/sceneLots'
import { commitNodeText } from './utils/nodeTextField'
import { resolveSceneAuthorProfile } from './sceneProfileStore'
import { noteGraphEditorMounted, noteGraphEditorUnmounted } from './utils/dialogueOrigin'

vi.mock('../api/graphGenerationJobs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/graphGenerationJobs')>()),
  createGenerateNodeJob: vi.fn(),
  cancelGenerateNodeJob: vi.fn(),
}))
vi.mock('../api/sceneLots', () => ({
  previewSceneLot: vi.fn(),
  startSceneLot: vi.fn(),
  getSceneLot: vi.fn(),
  getSceneLotForDialogue: vi.fn(),
  cancelSceneLot: vi.fn(),
  abandonSceneLot: vi.fn(),
  acknowledgeSceneLotResults: vi.fn(),
}))
vi.mock('../api/graph', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/graph')>()),
  rejectNode: vi.fn(),
}))
vi.mock('../api/llmUsage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/llmUsage')>()),
  markNodeDeleted: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('../api/costs', () => ({
  getBudget: vi.fn().mockResolvedValue({ quota: 20, amount: 1, percentage: 5, remaining: 19 }),
}))
vi.mock('./sceneProfileStore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./sceneProfileStore')>()),
  resolveSceneAuthorProfile: vi.fn(),
}))
vi.mock('../api/documents', () => ({
  getDocument: vi.fn(),
  getLayout: vi.fn().mockRejectedValue(new Error('pas de layout')),
  putDocument: vi.fn().mockResolvedValue({ revision: 2 }),
  putLayout: vi.fn().mockResolvedValue({ revision: 2 }),
  putDocumentKeepalive: vi.fn(),
  putLayoutKeepalive: vi.fn(),
}))
vi.mock('../api/editJournal', () => ({
  getEditJournal: vi.fn(),
  putEditJournal: vi.fn().mockResolvedValue({ revision: 2 }),
  putEditJournalKeepalive: vi.fn().mockResolvedValue(null),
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
const OTHER = 'autre'
const doc = (choices: Record<string, unknown>[], extra: Record<string, unknown> = {}) => ({
  schemaVersion: '1.1.0',
  nodes: [{ id: 'START', speaker: 'Grish', line: 'Bonjour.', choices, ...extra }],
})
const DOC = doc([
  { choiceId: 'c-a', text: 'Réparez.', targetNode: 'END' },
  { choiceId: 'c-b', text: 'Partez.', targetNode: 'END' },
])
const TESTED = doc([{ choiceId: 'c-t', text: 'Forcez.', test: 'Force+Athlétisme:8' }])
const TARGET: WriteSlotTarget = { parentNodeId: 'START', choiceIndex: 1, outcome: null, speaker: 'Grish' }
const KEY = writeSlotKey(SCENE, TARGET)
const GK = generatedKey(SCENE, 'gen-1')
const VK = variantKey(SCENE, 'gen-1')

const result = (id: string, line: string, index: number | null = 1) => ({
  node: { id, speaker: 'Grish', line, choices: [{ choiceId: 'g0', text: 'Adieu.' }] },
  suggested_connections: [{ from: 'START', to: id, via_choice_index: index ?? undefined, connection_type: 'choice' }],
  parent_node_id: 'START',
})

const slots = () => useWriteSlotStore.getState()
const texts = () => useReceivedTextsStore.getState().texts
const node = (id: string) => useGraphStore.getState().nodes.find((n) => n.id === id)
const lineOf = (id: string) => node(id)?.data?.line
const choices = () => node('START')?.data?.choices as Array<Record<string, unknown>>
const source = () => FakeEventSource.instances[FakeEventSource.instances.length - 1]
const flush = () => act(async () => new Promise<void>((resolve) => setTimeout(resolve, 0)))

async function load(document: unknown = DOC, id = SCENE) {
  await act(async () => {
    await useGraphStore.getState().loadDialogueFromRawJson(JSON.stringify(document), id)
  })
}

async function complete(line: string, callId = 'call-1', id = 'gen-1') {
  await act(async () => {
    source().emit({ type: 'complete', result: result(id, line), cost_usd: 0.02, call_id: callId })
  })
  await flush()
}

/** Rechargement de la page : mémoire perdue, stockages du navigateur gardés. */
async function reloadPage(document: unknown = DOC) {
  const kept = [sessionStorage, localStorage].map((storage) => Object.entries({ ...storage }))
  act(() => slots().reset())
  ;[sessionStorage, localStorage].forEach((storage, i) => {
    storage.clear()
    for (const [key, value] of kept[i]) storage.setItem(key, value as string)
  })
  useReceivedTextsStore.getState().reload()
  FakeEventSource.instances = []
  await load(document)
  act(() => slots().resumeJobs(SCENE))
  await flush()
}

async function firstReply() {
  await act(async () => {
    await slots().generate(TARGET)
  })
  await complete('Texte un.')
}

async function variant(line: string, callId: string) {
  await act(async () => {
    await slots().variant('gen-1')
  })
  await complete(line, callId, `x-${callId}`)
}

const LOT_SLOTS = ['c-a', 'c-b'].map((choice_key, index) => ({
  key: `START|${index}|-`,
  parent_node_id: 'START',
  choice_index: index,
  outcome: null,
  outcome_rank: null,
  level: 0,
  choice_key,
}))
function lot(overrides: Partial<SceneLotJob> = {}): SceneLotJob {
  return {
    job_id: 'lot-1',
    dialogue_id: SCENE,
    status: 'interrupted',
    current: 0,
    total: 2,
    detail: '',
    cancelled: false,
    created_at: '2026-12-23T10:00:00',
    slots: LOT_SLOTS,
    results: {},
    prompt_tokens: 1,
    completion_tokens: 1,
    estimated_cost_eur: 0,
    spent_tokens: 0,
    spent_cost_eur: 0,
    ...overrides,
  } as SceneLotJob
}
const lotResult = (index: number, line: string) => ({
  key: `START|${index}|-`,
  status: 'ok' as const,
  response: result(`lot-${index}`, line, index),
  call_id: `lot-call-${index}`,
  cost_usd: 0.01,
})

let jobs = 0
beforeEach(async () => {
  FakeEventSource.instances = []
  jobs = 0
  sessionStorage.clear()
  localStorage.removeItem(RECEIVED_TEXTS_STORAGE_KEY)
  vi.clearAllMocks()
  vi.stubGlobal('EventSource', FakeEventSource)
  vi.mocked(createGenerateNodeJob).mockImplementation(async () => {
    jobs += 1
    return { job_id: `job-${jobs}`, stream_url: `/jobs/job-${jobs}/stream`, status: 'running' }
  })
  vi.mocked(acknowledgeSceneLotResults).mockResolvedValue(undefined as never)
  vi.mocked(rejectNodeApi).mockResolvedValue({} as never)
  vi.mocked(resolveSceneAuthorProfile).mockResolvedValue(undefined)
  vi.mocked(getEditJournal).mockResolvedValue({ journal: { entries: {} }, revision: 1 })
  slots().reset()
  useSceneLotStore.getState().reset()
  useEditJournalStore.getState().reset()
  useGraphStore.getState().resetGraph()
  useReceivedTextsStore.getState().reload()
  await load()
})
afterEach(() => {
  slots().reset()
  useSceneLotStore.getState().reset()
  useEditJournalStore.getState().reset()
  vi.unstubAllGlobals()
})

describe('résultat fini, scène fermée (F4)', () => {
  it('page rechargée : le texte est rendu dans son emplacement et se pose', async () => {
    await act(async () => {
      await slots().generate(TARGET)
    })
    await load(DOC, OTHER)
    await complete('Fini ailleurs.')
    await reloadPage()
    expect(slots().generations[KEY]).toMatchObject({ status: 'ready', draft: { line: 'Fini ailleurs.' } })
    await act(async () => {
      await slots().keepWritten(KEY)
    })
    expect(choices()[1].targetNode).toBe('gen-1')
    // Posé : plus rien à rendre au rechargement suivant.
    await reloadPage()
    expect(slots().generations[KEY]).toBeUndefined()
  })

  it('une réponse d’avant supprimée entre-temps : le texte suit sa réponse', async () => {
    await act(async () => {
      await slots().generate(TARGET)
    })
    await load(DOC, OTHER)
    await complete('Fini ailleurs.')
    await reloadPage(doc([{ choiceId: 'c-b', text: 'Partez.', targetNode: 'END' }]))
    expect(slots().generations[writeSlotKey(SCENE, { ...TARGET, choiceIndex: 0 })]).toMatchObject({
      status: 'ready',
      target: { choiceIndex: 0 },
    })
  })
})

describe('Accueil : le graphe reste en mémoire, son éditeur est démonté (F4)', () => {
  afterEach(() => noteGraphEditorMounted())

  it('suite finie pendant ce temps : elle attend au lieu de se poser dans un graphe que rien n’enregistre', async () => {
    await act(async () => {
      await slots().generate(TARGET)
    })
    noteGraphEditorUnmounted(useGraphStore.getState())
    await complete('Fini à l’Accueil.')
    expect(node('gen-1')).toBeUndefined()
    expect(slots().generations[KEY]?.status).toBe('ready')
    await reloadPage()
    expect(slots().generations[KEY]).toMatchObject({ status: 'ready', draft: { line: 'Fini à l’Accueil.' } })
  })

  it('suite d’un lot : ni posée ni notée au serveur avant le retour', async () => {
    const job = lot({ status: 'completed', results: { 'START|0|-': lotResult(0, 'Pour A.') } })
    vi.mocked(getSceneLotForDialogue).mockResolvedValue(job)
    noteGraphEditorUnmounted(useGraphStore.getState())
    await act(async () => useSceneLotStore.getState().resumeForDialogue(SCENE))
    await flush()
    expect(node('lot-0')).toBeUndefined()
    expect(acknowledgeSceneLotResults).not.toHaveBeenCalled()
    noteGraphEditorMounted()
    await act(async () => useSceneLotStore.getState().resumeForDialogue(SCENE))
    await flush()
    expect(choices()[0].targetNode).toBe('lot-0')
    expect(acknowledgeSceneLotResults).toHaveBeenCalledTimes(1)
  })
})

describe('texte sans place', () => {
  it('réponse supprimée pendant l’écriture : gardé, rechargement compris, jusqu’à « Écarter »', async () => {
    await act(async () => {
      await slots().generate(TARGET)
    })
    act(() => useGraphStore.getState().removeChoice('START', 'c-b'))
    await complete('Payé, sans place.')
    expect(texts()).toMatchObject([{ dialogueId: SCENE, reason: 'target', line: 'Payé, sans place.', choices: ['Adieu.'], costUsd: 0.02 }])
    expect(slots().generations[KEY]).toBeUndefined()
    await reloadPage()
    expect(texts()).toHaveLength(1)
    act(() => useReceivedTextsStore.getState().dismiss(texts()[0].id))
    await reloadPage()
    expect(texts()).toEqual([])
  })

  it('réponse supprimée scène fermée, ou une fois le texte rendu : gardé sans place', async () => {
    await act(async () => {
      await slots().generate(TARGET)
    })
    await load(DOC, OTHER)
    await complete('Rendu.')
    await load()
    act(() => slots().resumeJobs(SCENE))
    expect(slots().generations[KEY]?.status).toBe('ready')
    act(() => useGraphStore.getState().removeChoice('START', 'c-b'))
    await flush()
    expect(texts().map((t) => t.line)).toEqual(['Rendu.'])
    expect(slots().generations[KEY]).toBeUndefined()
  })
})

describe('options (F5, F6)', () => {
  it('« Réessayer » fini scène fermée : option ajoutée, la réplique affichée ne change pas', async () => {
    await firstReply()
    await act(async () => {
      await slots().retryOption('gen-1')
    })
    const saved = useGraphStore.getState().document
    await load(DOC, OTHER)
    await complete('Texte deux.', 'call-2')
    await load(saved)
    act(() => slots().resumeJobs(SCENE))
    await flush()
    expect(slots().replies[GK].options.map((o) => o.line)).toEqual(['Texte un.', 'Texte deux.'])
    expect(slots().replies[GK].shown).toBe(0)
    expect(lineOf('gen-1')).toBe('Texte un.')
    expect(slots().generations[VK]).toBeUndefined()
  })

  it('variante finie scène fermée puis page rechargée : options du journal gardées, la nouvelle ajoutée', async () => {
    await act(async () => {
      await useEditJournalStore.getState().load(SCENE, { canWrite: true })
    })
    await firstReply()
    await variant('Texte deux.', 'call-2')
    const entries = useEditJournalStore.getState().entries
    await act(async () => {
      await slots().variant('gen-1')
    })
    const saved = useGraphStore.getState().document
    await load(DOC, OTHER)
    await complete('Texte trois.', 'call-3')
    useEditJournalStore.getState().reset()
    vi.mocked(getEditJournal).mockResolvedValue({ journal: { entries }, revision: 3 })
    await reloadPage(saved)
    await act(async () => {
      await useEditJournalStore.getState().load(SCENE, { canWrite: true })
    })
    await flush()
    expect(slots().replies[GK].options.map((o) => o.line)).toEqual(['Texte un.', 'Texte deux.', 'Texte trois.'])
    expect(slots().replies[GK].options[slots().replies[GK].shown].line).toBe(lineOf('gen-1'))
  })

  it('le serveur sait si l’appel écrit une suite, ou une variante de quelle réplique (story 13.1)', async () => {
    await firstReply()
    await variant('Texte deux.', 'call-2')
    const requests = vi.mocked(createGenerateNodeJob).mock.calls.map(([request]) => request.variant_of)
    expect(requests).toEqual([undefined, 'gen-1'])
  })

  it('variante, CTRL+Z, ‹ puis › : l’option affichée est celle du nœud et chacune garde son texte', async () => {
    await firstReply()
    act(() => commitNodeText('gen-1', 'line', 'Texte un, retouché.'))
    act(() => useGraphStore.getState().endFieldEditBurst())
    await variant('Texte deux.', 'call-2')
    act(() => useGraphStore.getState().undo())
    expect(lineOf('gen-1')).toBe('Texte un.')
    expect(slots().replies[GK].shown).toBe(0)
    act(() => slots().showOption('gen-1', 1))
    expect(lineOf('gen-1')).toBe('Texte deux.')
    act(() => slots().showOption('gen-1', 0))
    expect(lineOf('gen-1')).toBe('Texte un.')
    expect(slots().replies[GK].options.map((o) => o.line)).toEqual(['Texte un.', 'Texte deux.'])
  })

  it('CTRL+Z puis CTRL+Y : l’option revient avec le texte', async () => {
    await firstReply()
    act(() => commitNodeText('gen-1', 'line', 'Texte un, retouché.'))
    act(() => useGraphStore.getState().endFieldEditBurst())
    await variant('Texte deux.', 'call-2')
    act(() => useGraphStore.getState().undo())
    act(() => useGraphStore.getState().redo())
    expect(lineOf('gen-1')).toBe('Texte deux.')
    expect(slots().replies[GK].shown).toBe(1)
    expect(slots().replies[GK].options.map((o) => o.line)).toEqual(['Texte un, retouché.', 'Texte deux.'])
  })
})

describe('« 4 ISSUES » puis autre scène (F7)', () => {
  it('quatre requêtes, toutes sur la scène de départ', async () => {
    await load(TESTED)
    let release!: (value: { job_id: string; stream_url: string; status: string }) => void
    vi.mocked(createGenerateNodeJob).mockImplementationOnce(
      () => new Promise((resolve) => { release = resolve as typeof release }) as never,
    )
    let done!: Promise<boolean>
    await act(async () => {
      done = slots().generate({ parentNodeId: 'START', choiceIndex: 0, outcome: null, speaker: 'Grish' })
    })
    await load(doc([{ choiceId: 'z', text: 'Ailleurs.', test: 'Ruse+Discrétion:4' }], { line: 'Autre scène.' }), OTHER)
    await act(async () => {
      release({ job_id: 'job-0', stream_url: '/jobs/job-0/stream', status: 'running' })
      await done
    })
    const requests = vi.mocked(createGenerateNodeJob).mock.calls.map(([request]) => request)
    expect(requests).toHaveLength(4)
    expect(new Set(requests.map((r) => r.target_outcome)).size).toBe(4)
    expect(requests.map((r) => (r.parent_node_content as { line: string }).line)).toEqual(Array(4).fill('Bonjour.'))
    expect(new Set(requests.map((r) => r.dialogue_id)).size).toBe(1)
    // Un résultat ne se pose pas dans l'autre scène.
    await complete('Reçue ailleurs.')
    expect(node('gen-1')).toBeUndefined()
  })
})

describe('lot et génération isolée (F3)', () => {
  const preview = (n: number): SceneLotPreviewResponse => ({
    counts: { scope: 'scene', slot_count: n, raw_count: 2, removed_empty: 0, removed_unreached: 0, removed_both: 0, removed_depth: 0, removed_busy: 2 - n },
    scopes: [],
    slots: LOT_SLOTS.slice(2 - n),
    parents: [],
    prompt_tokens: 1,
    completion_tokens: 1,
    estimated_cost_usd: 0,
    estimated_cost_eur: 0,
    model_id: 'm',
  })

  it('suite en génération : l’aperçu et le lancement la déclarent occupée', async () => {
    useSceneLotStore.setState({ dialogueId: SCENE })
    await act(async () => {
      await slots().generate({ ...TARGET, choiceIndex: 0 })
    })
    vi.mocked(previewSceneLot).mockResolvedValue(preview(1))
    vi.mocked(startSceneLot).mockResolvedValue(lot())
    useDrawerStore.getState().setAllowed('lot', true)
    await act(async () => void useDrawerStore.getState().openDrawer({ kind: 'lot' }))
    await flush()
    const busy = [{ parent_node_id: 'START', choice_key: 'c-a', outcome_rank: null }]
    expect(vi.mocked(previewSceneLot).mock.calls[0][0].busy_slots).toEqual(busy)
    await act(async () => useSceneLotStore.getState().launch())
    expect(vi.mocked(startSceneLot).mock.calls[0][0].busy_slots).toEqual(busy)
  })

  it('texte reçu qui attend dans l’emplacement : occupé aussi', async () => {
    await act(async () => {
      await slots().generate({ ...TARGET, choiceIndex: 0 })
    })
    await load(DOC, OTHER)
    await complete('Attend.')
    await load()
    act(() => slots().resumeJobs(SCENE))
    useSceneLotStore.setState({ dialogueId: SCENE })
    vi.mocked(previewSceneLot).mockResolvedValue(preview(1))
    await act(async () => useSceneLotStore.getState().refreshPreview())
    expect(vi.mocked(previewSceneLot).mock.calls[0][0].busy_slots).toEqual([
      { parent_node_id: 'START', choice_key: 'c-a', outcome_rank: null },
    ])
  })

  it('emplacement que le lot doit encore écrire : refus qui nomme le lot, aucun appel, puis permis', async () => {
    useSceneLotStore.setState({ dialogueId: SCENE, job: lot({ status: 'running', results: { 'START|0|-': { ...lotResult(0, 'x'), applied: true } } }) })
    let launched = true
    await act(async () => {
      launched = await slots().generate(TARGET)
    })
    expect(launched).toBe(false)
    expect(createGenerateNodeJob).not.toHaveBeenCalled()
    expect(slots().blocked[KEY]).toMatch(/lot/i)
    // Taper reste possible : aucune génération n'occupe l'emplacement.
    expect(slots().generations[KEY]).toBeUndefined()
    useSceneLotStore.setState({ job: lot({ status: 'cancelled' }) })
    await act(async () => {
      launched = await slots().generate(TARGET)
    })
    expect(launched).toBe(true)
  })

  it('réponse déplacée pendant sa génération : un second CTRL+↵ ne la paie pas deux fois', async () => {
    await act(async () => {
      await slots().generate(TARGET)
    })
    act(() => useGraphStore.getState().removeChoice('START', 'c-a'))
    await act(async () => {
      await slots().generate({ ...TARGET, choiceIndex: 0 })
    })
    expect(createGenerateNodeJob).toHaveBeenCalledTimes(1)
  })
})

describe('lot et changement de scène (F7)', () => {
  const openScene = async (id: string, job: SceneLotJob | null) => {
    await load(DOC, id)
    vi.mocked(getSceneLotForDialogue).mockResolvedValue(job)
    await act(async () => {
      await useSceneLotStore.getState().resumeForDialogue(id)
    })
  }
  const PREVIEW = { slots: LOT_SLOTS, scopes: [], counts: {} } as unknown as SceneLotPreviewResponse

  it.each(['réponse', 'erreur'] as const)('lancement parti de A, %s arrivée sur B : B ne change pas', async (kind) => {
    await openScene(SCENE, null)
    useSceneLotStore.setState({ preview: PREVIEW })
    let settle!: () => void
    vi.mocked(startSceneLot).mockImplementation(
      () => new Promise((resolve, reject) => {
        settle = () => (kind === 'réponse' ? resolve(lot()) : reject(new Error('refus de A')))
      }),
    )
    let launched!: Promise<void>
    await act(async () => {
      launched = useSceneLotStore.getState().launch()
    })
    await openScene(OTHER, null)
    expect(useSceneLotStore.getState().launching).toBe(false)
    await act(async () => {
      settle()
      await launched
    })
    expect(useSceneLotStore.getState()).toMatchObject({ dialogueId: OTHER, job: null, launchError: null, launching: false })
    await openScene(SCENE, lot())
    expect(useSceneLotStore.getState().job?.job_id).toBe('lot-1')
  })

  it('interruption partie de A, réponse arrivée sur B : B ne change pas', async () => {
    await openScene(SCENE, null)
    useSceneLotStore.setState({ job: lot({ status: 'running' }) })
    let settle!: (job: SceneLotJob) => void
    vi.mocked(cancelSceneLot).mockImplementation(() => new Promise((resolve) => { settle = resolve }))
    let cancelled!: Promise<void>
    await act(async () => {
      cancelled = useSceneLotStore.getState().cancel()
    })
    await openScene(OTHER, null)
    await act(async () => {
      settle(lot({ status: 'cancelled' }))
      await cancelled
    })
    expect(useSceneLotStore.getState().job).toBeNull()
  })

  it('scène quittée pendant la préparation : le lot part avec les répliques de A, ou ne part pas', async () => {
    await openScene(SCENE, null)
    useSceneLotStore.setState({ preview: PREVIEW })
    let ready!: () => void
    vi.mocked(resolveSceneAuthorProfile).mockImplementation(() => new Promise((resolve) => { ready = () => resolve(undefined) }))
    vi.mocked(startSceneLot).mockResolvedValue(lot())
    let launched!: Promise<void>
    await act(async () => {
      launched = useSceneLotStore.getState().launch()
    })
    vi.mocked(getSceneLotForDialogue).mockResolvedValue(null)
    await load(doc([{ choiceId: 'z', text: 'Z', targetNode: 'END' }], { line: 'Autre scène.' }), OTHER)
    await act(async () => {
      ready()
      await launched
    })
    for (const [body] of vi.mocked(startSceneLot).mock.calls) {
      expect((body.parents[0].parent_node_content as { line: string }).line).toBe('Bonjour.')
    }
  })

  it('réponse supprimée pendant le lot : son texte est gardé sans place, une seule fois', async () => {
    const job = lot({ status: 'completed', results: { 'START|0|-': lotResult(0, 'Pour A.'), 'START|1|-': lotResult(1, 'Pour B.') } })
    act(() => useGraphStore.getState().removeChoice('START', 'c-a'))
    vi.mocked(getSceneLotForDialogue).mockResolvedValue(job)
    await act(async () => {
      await useSceneLotStore.getState().resumeForDialogue(SCENE)
    })
    expect(texts().map((t) => [t.reason, t.line])).toEqual([['target', 'Pour A.']])
    expect(choices()[0].targetNode).toBe('lot-1')
    expect(acknowledgeSceneLotResults).toHaveBeenCalledWith('lot-1', ['START|0|-', 'START|1|-'])
  })
})

describe('rejet puis un seul CTRL+Z (F8)', () => {
  it.each([
    ['réponse', doc([{ choiceId: 'c', text: 'Oui.', targetNode: 'node-x' }]), (n: Record<string, unknown>) => (n.choices as Array<Record<string, unknown>>)[0].targetNode],
    ['issue', doc([{ choiceId: 'c', text: 'Oui.', test: 'Force+Athlétisme:8', testFailureNode: 'node-x' }]), (n: Record<string, unknown>) => (n.choices as Array<Record<string, unknown>>)[0].testFailureNode],
    ['suite', doc([], { nextNode: 'node-x' }), (n: Record<string, unknown>) => n.nextNode],
  ] as const)('%s : la réplique revient reliée', async (_name, document, link) => {
    await load({ ...document, nodes: [...document.nodes, { id: 'node-x', speaker: 'Grish', line: 'Suite.' }] })
    const edges = useGraphStore.getState().edges.length
    await act(async () => {
      await useGraphStore.getState().rejectNode('node-x').catch(() => {})
    })
    expect(node('node-x')).toBeUndefined()
    act(() => useGraphStore.getState().undo())
    expect(node('node-x')).toBeDefined()
    expect(link(node('START')?.data as Record<string, unknown>)).toBe('node-x')
    expect(useGraphStore.getState().edges).toHaveLength(edges)
  })
})

describe('constats de revue', () => {
  const THREE = doc(['a', 'b', 'c'].map((k) => ({ choiceId: `c-${k}`, text: `Réponse ${k}.`, targetNode: 'END' })))
  const at = (choiceIndex: number) => writeSlotKey(SCENE, { ...TARGET, choiceIndex })
  const generateAt = (choiceIndex: number) =>
    act(async () => {
      await slots().generate({ ...TARGET, choiceIndex })
    })
  const emit = (event: Record<string, unknown>, from = source()) => act(async () => from.emit(event))
  const cut = (from = source()) =>
    act(async () => {
      from.readyState = 2
      from.onerror?.()
    })
  const partial = { title: '', line: 'Texte partiel.', choices: [] }

  it('autre scène en chargement : ni suite de lot ni variante posées dans le graphe quitté', async () => {
    await firstReply()
    await act(async () => {
      await slots().variant('gen-1')
    })
    useGraphStore.getState().incrementLoadSeq()
    useGraphStore.setState({ isLoading: true })
    await complete('Texte deux.', 'call-2')
    expect(lineOf('gen-1')).toBe('Texte un.')
    expect(slots().generations[VK]?.status).toBe('ready')
    const arrival = lot({ status: 'completed', results: { 'START|0|-': lotResult(0, 'Pour A.') } })
    vi.mocked(getSceneLotForDialogue).mockResolvedValue(arrival)
    await act(async () => useSceneLotStore.getState().resumeForDialogue(SCENE))
    expect(node('lot-0')).toBeUndefined()
    expect(acknowledgeSceneLotResults).not.toHaveBeenCalled()
  })

  it('deux jobs repris après la suppression d’une réponse d’avant : aucun n’est oublié', async () => {
    await load(THREE)
    await generateAt(2)
    await generateAt(1)
    await reloadPage(doc(['b', 'c'].map((k) => ({ choiceId: `c-${k}`, text: `Réponse ${k}.`, targetNode: 'END' }))))
    expect(slots().generations[at(0)]).toMatchObject({ choiceKey: 'c-b', jobId: 'job-2' })
    expect(slots().generations[at(1)]).toMatchObject({ choiceKey: 'c-c', jobId: 'job-1' })
  })

  it('CTRL+Z d’une suppression : chaque texte en attente revient sous sa réponse', async () => {
    await load(THREE)
    await generateAt(1)
    await generateAt(2)
    const [b, c] = FakeEventSource.instances
    await load(DOC, OTHER)
    await emit({ type: 'complete', result: result('gen-b', 'Pour B.'), call_id: 'b' }, b)
    await emit({ type: 'complete', result: result('gen-c', 'Pour C.', 2), call_id: 'c' }, c)
    await load(THREE)
    act(() => slots().resumeJobs(SCENE))
    act(() => useGraphStore.getState().removeChoice('START', 'c-a'))
    expect(slots().generations[at(0)]?.draft.line).toBe('Pour B.')
    act(() => useGraphStore.getState().undo())
    expect(slots().generations[at(0)]).toBeUndefined()
    expect(slots().generations[at(1)]?.draft.line).toBe('Pour B.')
    expect(slots().generations[at(2)]?.draft.line).toBe('Pour C.')
  })

  it.each([
    ['interrompu', { type: 'cancelled', draft: partial, cost_engaged_usd: 0.01 }, 'interrupted'],
    ['en erreur', { type: 'error', message: 'Panne', code: 'api_error', draft: partial, cost_engaged_usd: 0.01 }, 'error'],
  ])('texte %s : encore là après rechargement', async (_name, event, status) => {
    await generateAt(1)
    await emit(event)
    await reloadPage()
    expect(slots().generations[KEY]).toMatchObject({ status, draft: { line: 'Texte partiel.' } })
  })

  it('job repris puis arrêté avec un texte : montré, pas oublié', async () => {
    await generateAt(1)
    await reloadPage()
    await emit({ type: 'error', message: 'Panne', code: 'api_error', draft: partial })
    expect(slots().generations[KEY]).toMatchObject({ status: 'error', draft: { line: 'Texte partiel.' } })
  })

  it('serveur injoignable à la reprise : job gardé, « Réessayer » rouvre le même flux sans repayer', async () => {
    await generateAt(1)
    await reloadPage()
    await cut()
    expect(slots().generations[KEY]).toMatchObject({ status: 'error', error: { code: 'network' } })
    await reloadPage()
    await cut()
    await act(async () => {
      await slots().retry(KEY)
    })
    expect(createGenerateNodeJob).toHaveBeenCalledTimes(1)
    expect(source().url).toBe('/jobs/job-1/stream')
    await complete('Récupéré.')
    expect(choices()[1].targetNode).toBe('gen-1')
  })

  it('« Réessayer » sur un job que le serveur ne connaît plus : nouvelle génération', async () => {
    await generateAt(1)
    await cut()
    await act(async () => {
      await slots().retry(KEY)
    })
    await emit({ type: 'error', message: 'Job introuvable', code: 'not_found' })
    await flush()
    expect(createGenerateNodeJob).toHaveBeenCalledTimes(2)
    expect(slots().generations[KEY]?.status).toBe('streaming')
  })

  it('réponse supprimée puis génération arrêtée : le texte partiel va aux sans place', async () => {
    await generateAt(1)
    act(() => useGraphStore.getState().removeChoice('START', 'c-b'))
    await emit({ type: 'cancelled', draft: partial, cost_engaged_usd: 0.01 })
    expect(texts().map((t) => t.line)).toEqual(['Texte partiel.'])
    expect(slots().generations[KEY]).toBeUndefined()
  })

  it('réplique supprimée avec une variante interrompue : texte gardé sans place', async () => {
    await firstReply()
    await act(async () => {
      await slots().variant('gen-1')
    })
    await emit({ type: 'cancelled', draft: partial, cost_engaged_usd: 0.01 })
    act(() => useGraphStore.getState().deleteNode('gen-1'))
    expect(texts().map((t) => t.line)).toEqual(['Texte partiel.'])
  })

  it('« 4 ISSUES » ne remplace pas un texte interrompu', async () => {
    await load(TESTED)
    const target = { parentNodeId: 'START', choiceIndex: 0, speaker: 'Grish' }
    await act(async () => {
      await slots().generate({ ...target, outcome: 'success' })
    })
    await emit({ type: 'cancelled', draft: partial })
    await act(async () => {
      await slots().generate({ ...target, outcome: null })
    })
    expect(createGenerateNodeJob).toHaveBeenCalledTimes(4)
    expect(slots().generations[writeSlotKey(SCENE, { ...target, outcome: 'success' })].draft.line).toBe('Texte partiel.')
  })

  it('stockage du poste refusé : un second texte sans place n’efface pas le premier', () => {
    const refuse = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    const text = { dialogueId: SCENE, reason: 'target' as const, speaker: '', title: '', choices: [], costUsd: 0 }
    try {
      for (const id of ['1', '2', '3']) useReceivedTextsStore.getState().keep({ ...text, id, line: id })
      useReceivedTextsStore.getState().dismiss('2')
      expect(texts().map((t) => t.id)).toEqual(['1', '3'])
    } finally {
      refuse.mockRestore()
      for (const { id } of texts()) useReceivedTextsStore.getState().dismiss(id)
    }
  })

  it('lancement du lot en cours : ses suites refusent déjà une génération isolée', async () => {
    vi.mocked(getSceneLotForDialogue).mockResolvedValue(null)
    await act(async () => useSceneLotStore.getState().resumeForDialogue(SCENE))
    useSceneLotStore.setState({ preview: { slots: LOT_SLOTS, scopes: [], counts: {} } as unknown as SceneLotPreviewResponse })
    let refuse!: (error: Error) => void
    vi.mocked(startSceneLot).mockImplementation(() => new Promise((_, reject) => { refuse = reject }))
    let launched!: Promise<void>
    await act(async () => {
      launched = useSceneLotStore.getState().launch()
    })
    await generateAt(1)
    expect(createGenerateNodeJob).not.toHaveBeenCalled()
    expect(slots().blocked[KEY]).toMatch(/lot/i)
    await act(async () => {
      refuse(new Error('refusé'))
      await launched
    })
    expect(slots().blocked[KEY]).toBeUndefined()
    await generateAt(1)
    expect(createGenerateNodeJob).toHaveBeenCalledTimes(1)
  })

  it('lot de la scène pas encore lu : génération isolée refusée jusqu’à la réponse', async () => {
    let answer!: (job: null) => void
    vi.mocked(getSceneLotForDialogue).mockImplementation(() => new Promise((resolve) => { answer = resolve }))
    let resumed!: Promise<void>
    await act(async () => {
      resumed = useSceneLotStore.getState().resumeForDialogue(SCENE)
    })
    await generateAt(1)
    expect(createGenerateNodeJob).not.toHaveBeenCalled()
    await act(async () => {
      answer(null)
      await resumed
    })
    expect(slots().blocked[KEY]).toBeUndefined()
    await generateAt(1)
    expect(createGenerateNodeJob).toHaveBeenCalledTimes(1)
  })

  it('journal à une seule option, variante finie scène fermée : appel, coût et consigne gardés', async () => {
    await act(async () => {
      await useEditJournalStore.getState().load(SCENE, { canWrite: true })
    })
    await firstReply()
    const entries = useEditJournalStore.getState().entries
    await act(async () => {
      await slots().variant('gen-1')
    })
    const saved = useGraphStore.getState().document
    await load(DOC, OTHER)
    await complete('Texte deux.', 'call-2')
    useEditJournalStore.getState().reset()
    vi.mocked(getEditJournal).mockResolvedValue({ journal: { entries }, revision: 3 })
    await reloadPage(saved)
    await act(async () => {
      await useEditJournalStore.getState().load(SCENE, { canWrite: true })
    })
    expect(slots().replies[GK].options.map((o) => o.callId)).toEqual(['call-1', 'call-2'])
  })
})
