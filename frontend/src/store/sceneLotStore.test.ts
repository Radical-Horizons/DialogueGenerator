/**
 * Lot par emplacement côté front (story 20.12 lot B) : aperçu sans génération, lancement avec les
 * clés de l'aperçu, pose idempotente des résultats (À VALIDER, option, provenance), emplacement
 * fermé entre-temps, autre dialogue ouvert, reprise au chargement, 409 et 429. Client API
 * espionné : aucun appel LLM.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from '@testing-library/react'
import { useGraphStore } from './graphStore'
import { useDrawerStore } from './drawerStore'
import { useSceneLotStore } from './sceneLotStore'
import { useEditJournalStore } from './editJournalStore'
import { useWriteSlotStore } from './writeSlotStore'
import { generatedKey } from './writeSlot/model'
import {
  acknowledgeSceneLotResults,
  getSceneLot,
  getSceneLotForDialogue,
  previewSceneLot,
  startSceneLot,
  type SceneLotJob,
  type SceneLotPreviewResponse,
} from '../api/sceneLots'
import { createGenerateNodeJob } from '../api/graphGenerationJobs'
import { getBudget } from '../api/costs'
import { rejectNode as rejectNodeApi } from '../api/graph'

vi.mock('../api/sceneLots', () => ({
  previewSceneLot: vi.fn(),
  startSceneLot: vi.fn(),
  getSceneLot: vi.fn(),
  getSceneLotForDialogue: vi.fn(),
  cancelSceneLot: vi.fn(),
  abandonSceneLot: vi.fn(),
  acknowledgeSceneLotResults: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../api/graphGenerationJobs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/graphGenerationJobs')>()),
  createGenerateNodeJob: vi.fn(),
}))

vi.mock('../api/graph', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/graph')>()),
  acceptNode: vi.fn().mockResolvedValue({}),
  rejectNode: vi.fn().mockResolvedValue({}),
}))

vi.mock('../api/llmUsage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/llmUsage')>()),
  postOptionKept: vi.fn().mockResolvedValue(undefined),
  markNodeDeleted: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../api/editJournal', () => ({
  getEditJournal: vi.fn().mockResolvedValue({ journal: { entries: {} }, revision: 1 }),
  putEditJournal: vi.fn().mockResolvedValue({ revision: 2 }),
  putEditJournalKeepalive: vi.fn().mockResolvedValue({ revision: 2 }),
}))

vi.mock('../api/costs', () => ({
  getBudget: vi.fn().mockResolvedValue({ quota: 20, amount: 1, percentage: 5, remaining: 19 }),
}))

vi.mock('./sceneProfileStore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./sceneProfileStore')>()),
  resolveSceneAuthorProfile: vi.fn().mockResolvedValue(undefined),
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

const SLOTS = [
  { key: 'START|0|-', parent_node_id: 'START', choice_index: 0, outcome: null, outcome_rank: null, level: 0, choice_key: 'c-a' },
  { key: 'START|1|-', parent_node_id: 'START', choice_index: 1, outcome: null, outcome_rank: null, level: 0, choice_key: 'c-b' },
]

const counts = (scope: 'choice' | 'node' | 'level' | 'scene', slot_count: number) => ({
  scope,
  slot_count,
  raw_count: slot_count,
  removed_empty: 0,
  removed_unreached: 0,
  removed_both: 0,
  removed_depth: 0,
})

const PREVIEW: SceneLotPreviewResponse = {
  counts: counts('scene', 2),
  scopes: [counts('level', 0), counts('scene', 2)],
  slots: SLOTS,
  parents: [{ parent_node_id: 'START', slot_count: 2, prompt_tokens_per_slot: 1000, completion_tokens_per_slot: 200 }],
  prompt_tokens: 2000,
  completion_tokens: 400,
  estimated_cost_usd: 0.05,
  estimated_cost_eur: 0.046,
  model_id: 'gpt-test',
}

const response = (id: string, choiceIndex: number) => ({
  node: { id, speaker: 'Grish', line: `Réplique ${id}.`, choices: [{ choiceId: 'g0', text: 'Et ensuite ?' }] },
  suggested_connections: [{ from: 'START', to: id, via_choice_index: choiceIndex, connection_type: 'choice' }],
  parent_node_id: 'START',
})

function job(overrides: Partial<SceneLotJob> = {}): SceneLotJob {
  return {
    job_id: 'lot-1',
    dialogue_id: SCENE,
    status: 'completed',
    current: 2,
    total: 2,
    detail: '',
    cancelled: false,
    created_at: '2026-12-16T10:00:00',
    slots: SLOTS,
    results: {
      'START|0|-': { key: 'START|0|-', status: 'ok', response: response('lot-a', 0), call_id: 'call-a', cost_usd: 0.01 },
      'START|1|-': { key: 'START|1|-', status: 'ok', response: response('lot-b', 1), call_id: 'call-b', cost_usd: 0.01 },
    },
    prompt_tokens: 2000,
    completion_tokens: 400,
    estimated_cost_eur: 0.046,
    spent_tokens: 11_830,
    spent_cost_eur: 0.0184,
    ...overrides,
  }
}

async function load(id = SCENE) {
  await act(async () => {
    await useGraphStore.getState().loadDialogueFromRawJson(JSON.stringify(DOC), id)
  })
}

const node = (id: string) => useGraphStore.getState().nodes.find((n) => n.id === id)
const startChoices = () => node('START')?.data?.choices as Array<{ choiceId: string; targetNode?: string }>
const flush = () => act(async () => {
  await new Promise((resolve) => setTimeout(resolve, 0))
})

beforeEach(async () => {
  vi.clearAllMocks()
  vi.mocked(acknowledgeSceneLotResults).mockResolvedValue(undefined as never)
  useSceneLotStore.getState().reset()
  useWriteSlotStore.getState().reset()
  await load()
  useSceneLotStore.setState({ dialogueId: SCENE })
  useDrawerStore.getState().setAllowed('lot', true)
  useDrawerStore.getState().closeDrawer()
})

afterEach(() => {
  useSceneLotStore.getState().reset()
})

describe('sceneLotStore — réglage et lancement', () => {
  it("l'aperçu suit chaque réglage sans aucun appel de génération", async () => {
    vi.mocked(previewSceneLot).mockResolvedValue(PREVIEW)
    await act(async () => {
      useDrawerStore.getState().openDrawer({ kind: 'lot' })
    })
    await flush()
    act(() => useSceneLotStore.getState().setSettings({ skipEmpty: false }))
    await flush()

    expect(previewSceneLot).toHaveBeenCalledTimes(2)
    const body = vi.mocked(previewSceneLot).mock.calls[1][0]
    expect(body.scope).toBe('scene')
    expect(body.filters).toEqual({ skip_empty_responses: false, skip_unreached: true, max_depth: null })
    expect(body.parents.map((p) => p.parent_node_id)).toEqual(['START'])
    expect(useSceneLotStore.getState().preview).toEqual(PREVIEW)
    expect(startSceneLot).not.toHaveBeenCalled()
    expect(createGenerateNodeJob).not.toHaveBeenCalled()
  })

  it('une portée ancrée sans ancre passe visiblement à la scène', async () => {
    vi.mocked(previewSceneLot).mockResolvedValue(PREVIEW)
    act(() => useSceneLotStore.getState().setSettings({ scope: 'choice' }))
    await flush()
    expect(vi.mocked(previewSceneLot).mock.calls[0][0]).toMatchObject({ scope: 'scene', parent_node_id: null, choice_index: null })
    // Le bouton radio suit : la portée retenue est la scène.
    expect(useSceneLotStore.getState().settings.scope).toBe('scene')

    act(() => useSceneLotStore.getState().setAnchor({ parentNodeId: 'START', choiceIndex: 1 }))
    act(() => useSceneLotStore.getState().setSettings({ scope: 'scene' }))
    await flush()
    // L'ancre part même portée « scène » : le serveur compte les quatre portées.
    expect(vi.mocked(previewSceneLot).mock.calls.at(-1)?.[0]).toMatchObject({
      scope: 'scene',
      parent_node_id: 'START',
      choice_index: 1,
    })
    act(() => useSceneLotStore.getState().setSettings({ scope: 'choice' }))
    await flush()
    expect(vi.mocked(previewSceneLot).mock.calls.at(-1)?.[0]).toMatchObject({
      scope: 'choice',
      parent_node_id: 'START',
      choice_index: 1,
    })
  })

  it("le lancement envoie les clés de l'aperçu et une requête par parent, puis pose les résultats", async () => {
    vi.mocked(previewSceneLot).mockResolvedValue(PREVIEW)
    vi.mocked(startSceneLot).mockResolvedValue(job())
    await act(async () => {
      await useSceneLotStore.getState().refreshPreview()
    })
    await act(async () => {
      await useSceneLotStore.getState().launch()
    })
    await flush()

    const body = vi.mocked(startSceneLot).mock.calls[0][0]
    expect(body.dialogue_id).toBe(SCENE)
    expect(body.slot_keys).toEqual(['START|0|-', 'START|1|-'])
    expect(body.parents.map((p) => p.parent_node_id)).toEqual(['START'])
    // Le serveur tire de ces ids la `choice_key` de chaque emplacement : sans eux, rien ne se pose.
    const sent = body.dialogue_nodes as Array<{ choices: Array<{ choiceId?: string }> }>
    expect(sent[0].choices.map((c) => c.choiceId)).toEqual(['c-a', 'c-b'])
    expect(node('lot-a')?.data?.status).toBe('pending')
    expect(node('lot-b')?.data?.status).toBe('pending')
    expect(startChoices().map((c) => c.targetNode)).toEqual(['lot-a', 'lot-b'])
    // Option et provenance comme une arrivée d'emplacement.
    expect(useWriteSlotStore.getState().replies[generatedKey(SCENE, 'lot-a')]).toBeDefined()
  })

  it('version « Avant un lot » (10.5) : une seule, avant la première pose ; un lot déjà entamé n’en refait pas', async () => {
    const mark = useGraphStore.getState().markVersionOrigin
    const marks: number[] = []
    useGraphStore.setState({ markVersionOrigin: () => void marks.push(useGraphStore.getState().nodes.length) })
    try {
      const before = useGraphStore.getState().nodes.length
      vi.mocked(getSceneLotForDialogue).mockResolvedValue(job())
      useSceneLotStore.setState({ dialogueId: null })
      await act(async () => {
        await useSceneLotStore.getState().resumeForDialogue(SCENE)
      })
      await flush()
      expect(node('lot-b')).toBeDefined()
      expect(marks).toEqual([before])

      useSceneLotStore.getState().reset()
      await load()
      marks.length = 0
      const started = job({ job_id: 'lot-2' })
      started.results['START|0|-'] = { ...started.results['START|0|-'], applied: true }
      vi.mocked(getSceneLotForDialogue).mockResolvedValue(started)
      await act(async () => {
        await useSceneLotStore.getState().resumeForDialogue(SCENE)
      })
      await flush()
      expect(node('lot-b')).toBeDefined()
      expect(marks).toEqual([])
    } finally {
      useGraphStore.setState({ markVersionOrigin: mark })
    }
  })

  it.each([
    ['réponse partie', () => useGraphStore.setState((state) => ({
      nodes: state.nodes.map((n) => (n.id === 'START' ? { ...n, data: { ...n.data, choices: startChoices().slice(1) } } : n)),
    }))],
    ['scène quittée', () => useGraphStore.setState({ isLoading: true })],
  ])('version « Avant un lot » : %s pendant l’enregistrement, la marque attend la première vraie pose', async (_name, change) => {
    const { saveDialogue } = useGraphStore.getState()
    const marked = () => useGraphStore.getState().pendingVersionOrigins[SCENE]
    useGraphStore.setState({
      pendingVersionOrigins: {},
      hasUnsavedChanges: true,
      saveDialogue: vi.fn(async () => {
        change()
        useGraphStore.setState({ hasUnsavedChanges: false })
        return {} as never
      }),
    })
    const resume = async (results: SceneLotJob['results']) => {
      vi.mocked(getSceneLotForDialogue).mockResolvedValue(job({ results }))
      useSceneLotStore.setState({ dialogueId: null })
      await act(async () => {
        await useSceneLotStore.getState().resumeForDialogue(SCENE)
      })
      await flush()
      await flush()
    }
    try {
      const { results } = job()
      await resume({ 'START|0|-': results['START|0|-'] })
      expect(useGraphStore.getState().saveDialogue).toHaveBeenCalledTimes(1)
      expect(node('lot-a')).toBeUndefined()
      expect(marked()).toBeUndefined()

      useGraphStore.setState({ isLoading: false })
      await resume(results)
      expect(node('lot-b')).toBeDefined()
      expect(marked()).toEqual({ origin: 'lot' })
    } finally {
      useGraphStore.setState({ saveDialogue, pendingVersionOrigins: {} })
    }
  })

  it('invité : aucun lot demandé au serveur, qui les réserve aux comptes', async () => {
    vi.mocked(getSceneLotForDialogue).mockClear()
    await useSceneLotStore.getState().resumeForDialogue(SCENE, { readOnly: true, guest: true })
    expect(getSceneLotForDialogue).not.toHaveBeenCalled()
    expect(useSceneLotStore.getState()).toMatchObject({ dialogueId: SCENE, readOnly: true, job: null })
  })

  it('un résultat relu ne se repose pas', async () => {
    await act(async () => {
      await useSceneLotStore.getState().resumeForDialogue(SCENE)
    })
    vi.mocked(getSceneLotForDialogue).mockResolvedValue(job())
    useSceneLotStore.setState({ dialogueId: 'autre' })
    await act(async () => {
      await useSceneLotStore.getState().resumeForDialogue(SCENE)
    })
    await flush()
    const count = useGraphStore.getState().nodes.length
    const undo = useGraphStore.getState().undoStack.length
    await act(async () => {
      await useSceneLotStore.getState().resumeForDialogue(SCENE)
    })
    await flush()
    expect(useGraphStore.getState().nodes.length).toBe(count)
    expect(useGraphStore.getState().undoStack.length).toBe(undo)
  })

  it('une arrivée pose une seule étape d’undo', async () => {
    vi.mocked(getSceneLotForDialogue).mockResolvedValue(
      job({ slots: [SLOTS[1]], total: 1, results: { 'START|1|-': job().results['START|1|-'] } }),
    )
    useSceneLotStore.setState({ dialogueId: null })
    await act(async () => {
      await useSceneLotStore.getState().resumeForDialogue(SCENE)
    })
    await flush()
    expect(node('lot-b')).toBeDefined()
    act(() => useGraphStore.getState().undo())
    expect(node('lot-b')).toBeUndefined()
    expect(startChoices()[1].targetNode).toBe('END')
  })

  it('la version « Générée » d’une arrivée cite le modèle du lot', async () => {
    await act(async () => {
      await useEditJournalStore.getState().load(SCENE, { canWrite: true })
    })
    vi.mocked(getSceneLotForDialogue).mockResolvedValue(
      job({ model_id: 'gpt-du-lot', slots: [SLOTS[1]], total: 1, results: { 'START|1|-': job().results['START|1|-'] } }),
    )
    useSceneLotStore.setState({ dialogueId: null })
    await act(async () => {
      await useSceneLotStore.getState().resumeForDialogue(SCENE)
    })
    await flush()
    const versions = useEditJournalStore.getState().entries['lot-b']?.versions ?? []
    expect(versions.map((v) => [v.kind, v.model])).toEqual([['generee', 'gpt-du-lot']])
    useEditJournalStore.getState().reset()
  })

  it('un emplacement écrit à la main entre-temps ne reçoit rien et ne perd rien', async () => {
    act(() => {
      useGraphStore.getState().addNode({
        id: 'main',
        type: 'dialogueNode',
        position: { x: 0, y: 0 },
        data: { id: 'main', speaker: 'Grish', line: 'Écrit à la main.', choices: [] },
      } as never)
      useGraphStore.getState().connectNodes('START', 'main', 0, 'choice')
    })
    vi.mocked(getSceneLotForDialogue).mockResolvedValue(job())
    useSceneLotStore.setState({ dialogueId: null })
    await act(async () => {
      await useSceneLotStore.getState().resumeForDialogue(SCENE)
    })
    await flush()
    expect(node('lot-a')).toBeUndefined()
    expect(startChoices()[0].targetNode).toBe('main')
    expect(node('lot-b')?.data?.status).toBe('pending')
  })

  it("rien n'est posé dans un autre dialogue ouvert ; posé à la réouverture", async () => {
    await load('autre')
    vi.mocked(getSceneLotForDialogue).mockResolvedValue(job())
    useSceneLotStore.setState({ dialogueId: null })
    await act(async () => {
      await useSceneLotStore.getState().resumeForDialogue(SCENE)
    })
    await flush()
    expect(node('lot-a')).toBeUndefined()

    await load(SCENE)
    useSceneLotStore.setState({ dialogueId: null })
    await act(async () => {
      await useSceneLotStore.getState().resumeForDialogue(SCENE)
    })
    await flush()
    expect(node('lot-a')?.data?.status).toBe('pending')
  })

  it('409 SCENE_LOT_EXISTS : le lot existant est adopté', async () => {
    vi.mocked(previewSceneLot).mockResolvedValue(PREVIEW)
    vi.mocked(startSceneLot).mockRejectedValue({
      response: { status: 409, data: { error: { code: 'SCENE_LOT_EXISTS', message: 'déjà', details: { job_id: 'lot-1' } } } },
    })
    vi.mocked(getSceneLot).mockResolvedValue(job({ status: 'interrupted', results: {} }))
    await act(async () => {
      await useSceneLotStore.getState().refreshPreview()
      await useSceneLotStore.getState().launch()
    })
    expect(getSceneLot).toHaveBeenCalledWith('lot-1')
    expect(useSceneLotStore.getState().job?.status).toBe('interrupted')
    expect(useSceneLotStore.getState().launchError).toBeNull()
  })

  it('429 : la raison reste dans le tiroir, rien ne part ; budget atteint signalé', async () => {
    vi.mocked(previewSceneLot).mockResolvedValue(PREVIEW)
    vi.mocked(startSceneLot).mockRejectedValue({
      response: { status: 429, data: { error: { code: 'QUOTA_EXCEEDED', message: 'Monthly quota reached' } } },
    })
    vi.mocked(getBudget).mockResolvedValueOnce({ quota: 20, amount: 20, percentage: 100, remaining: 0 } as never)
    await act(async () => {
      await useSceneLotStore.getState().refreshPreview()
      await useSceneLotStore.getState().launch()
    })
    expect(useSceneLotStore.getState().job).toBeNull()
    expect(useSceneLotStore.getState().launchError).toEqual({ message: 'Monthly quota reached', budgetQuota: 20 })
  })

  it('reprise : resume_job_id et aucune clé envoyée', async () => {
    useSceneLotStore.setState({ job: job({ status: 'cancelled', results: {} }) })
    vi.mocked(startSceneLot).mockResolvedValue(job())
    await act(async () => {
      await useSceneLotStore.getState().resume()
    })
    expect(vi.mocked(startSceneLot).mock.calls[0][0]).toMatchObject({ resume_job_id: 'lot-1', slot_keys: [] })
  })
})


describe('sceneLotStore — revue (cible par clé, accusé, aperçu, appel en cours, lecture seule)', () => {
  it('réponse supprimée pendant le lot : chaque suite reste sous sa réponse, celle de la supprimée ne se pose pas', async () => {
    act(() => {
      useGraphStore.getState().removeChoice('START', 'c-a')
    })
    expect(startChoices().map((c) => c.choiceId)).toEqual(['c-b'])
    vi.mocked(getSceneLotForDialogue).mockResolvedValue(job())
    useSceneLotStore.setState({ dialogueId: null })
    await act(async () => {
      await useSceneLotStore.getState().resumeForDialogue(SCENE)
    })
    await flush()
    expect(node('lot-a')).toBeUndefined()
    expect(startChoices()[0].targetNode).toBe('lot-b')
    // Posé ou sans cible : les deux sont notés, aucun ne reviendra.
    expect(acknowledgeSceneLotResults).toHaveBeenCalledWith('lot-1', ['START|0|-', 'START|1|-'])
  })

  it('réplique rejetée puis scène rechargée : le résultat noté ne revient pas', async () => {
    vi.mocked(getSceneLotForDialogue).mockResolvedValue(job())
    useSceneLotStore.setState({ dialogueId: null })
    await act(async () => {
      await useSceneLotStore.getState().resumeForDialogue(SCENE)
    })
    await flush()
    expect(node('lot-a')).toBeDefined()
    act(() => useGraphStore.getState().deleteNode('lot-a'))
    expect(node('lot-a')).toBeUndefined()

    // Rechargement : mémoire du store perdue, le serveur rend les résultats notés.
    useSceneLotStore.getState().reset()
    await load()
    const acked = job()
    for (const key of Object.keys(acked.results)) acked.results[key] = { ...acked.results[key], applied: true }
    vi.mocked(getSceneLotForDialogue).mockResolvedValue(acked)
    await act(async () => {
      await useSceneLotStore.getState().resumeForDialogue(SCENE)
    })
    await flush()
    expect(node('lot-a')).toBeUndefined()
    expect(node('lot-b')).toBeUndefined()
  })

  it('CTRL+↵ sur un aperçu en calcul ou en échec : rien ne part', async () => {
    useSceneLotStore.setState({ preview: PREVIEW, previewLoading: true })
    await act(async () => {
      await useSceneLotStore.getState().launch()
    })
    useSceneLotStore.setState({ previewLoading: false, previewError: 'Estimation indisponible' })
    await act(async () => {
      await useSceneLotStore.getState().launch()
    })
    expect(startSceneLot).not.toHaveBeenCalled()
  })

  it("appel interrompu pas encore arrivé : le suivi continue, ni reprise ni abandon ; 409 JOB_ALREADY_RUNNING suit le lot", async () => {
    const busy = job({ status: 'cancelled', results: {}, busy: true })
    useSceneLotStore.setState({ job: busy })
    await act(async () => {
      await useSceneLotStore.getState().resume()
      await useSceneLotStore.getState().abandon()
    })
    expect(startSceneLot).not.toHaveBeenCalled()

    // Reprise refusée par le serveur (appel encore en cours) : on suit le lot, sans erreur affichée.
    useSceneLotStore.setState({ job: { ...busy, busy: false } })
    vi.mocked(startSceneLot).mockRejectedValue({
      response: { status: 409, data: { error: { code: 'JOB_ALREADY_RUNNING', message: 'déjà', details: { job_id: 'lot-1' } } } },
    })
    vi.mocked(getSceneLot).mockResolvedValue(busy)
    await act(async () => {
      await useSceneLotStore.getState().resume()
    })
    expect(getSceneLot).toHaveBeenCalledWith('lot-1')
    expect(useSceneLotStore.getState().launchError).toBeNull()
    expect(useSceneLotStore.getState().job?.busy).toBe(true)

    // L'appel arrive : le sondage, resté actif, pose son résultat.
    vi.mocked(getSceneLot).mockResolvedValue(
      job({ status: 'cancelled', busy: false, results: { 'START|1|-': job().results['START|1|-'] } }),
    )
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1000))
    })
    expect(node('lot-b')?.data?.status).toBe('pending')
  })

  it('lecture seule : le lot se suit, rien ne se pose', async () => {
    vi.mocked(getSceneLotForDialogue).mockResolvedValue(job())
    useSceneLotStore.setState({ dialogueId: null })
    await act(async () => {
      await useSceneLotStore.getState().resumeForDialogue(SCENE, { readOnly: true })
    })
    await flush()
    expect(useSceneLotStore.getState().job?.job_id).toBe('lot-1')
    expect(node('lot-a')).toBeUndefined()
    expect(acknowledgeSceneLotResults).not.toHaveBeenCalled()
  })
})

describe('sceneLotStore — revue en série (lot C)', () => {
  async function poseLot() {
    vi.mocked(getSceneLotForDialogue).mockResolvedValue(job())
    useSceneLotStore.setState({ dialogueId: null })
    await act(async () => {
      await useSceneLotStore.getState().resumeForDialogue(SCENE)
    })
    await flush()
  }

  it('ouvrir : première À VALIDER, tiroir fermé ; fermer garde la marque des rejets', async () => {
    await poseLot()
    act(() => void useDrawerStore.getState().openDrawer({ kind: 'lot' }))
    act(() => useSceneLotStore.getState().openReview())
    expect(useSceneLotStore.getState()).toMatchObject({ reviewOpen: true, reviewCurrent: 'START|0|-' })
    expect(useDrawerStore.getState().open).toBeNull()
    act(() => useSceneLotStore.getState().markReviewRejected('START|0|-'))
    act(() => useSceneLotStore.getState().closeReview())
    expect(useSceneLotStore.getState().reviewOpen).toBe(false)
    expect(useSceneLotStore.getState().reviewRejected.has('START|0|-')).toBe(true)
    // Le tiroir remplace la revue.
    act(() => useSceneLotStore.getState().openReview())
    act(() => void useDrawerStore.getState().openDrawer({ kind: 'lot' }))
    expect(useSceneLotStore.getState().reviewOpen).toBe(false)
  })

  it('lecture seule ou sans lot : pas de revue', async () => {
    act(() => useSceneLotStore.getState().openReview())
    expect(useSceneLotStore.getState().reviewOpen).toBe(false)
    await poseLot()
    useSceneLotStore.setState({ readOnly: true })
    act(() => useSceneLotStore.getState().openReview())
    expect(useSceneLotStore.getState().reviewOpen).toBe(false)
  })

  it('reset et autre dialogue vident la revue', async () => {
    await poseLot()
    act(() => useSceneLotStore.getState().openReview())
    act(() => useSceneLotStore.getState().markReviewRejected('START|1|-'))
    vi.mocked(getSceneLotForDialogue).mockResolvedValue(null as never)
    await act(async () => {
      await useSceneLotStore.getState().resumeForDialogue('autre')
    })
    expect(useSceneLotStore.getState()).toMatchObject({ reviewOpen: false, reviewCurrent: null })
    expect(useSceneLotStore.getState().reviewRejected.size).toBe(0)
  })

  it('rejectReply : la réplique part avec ses options, la réponse redevient à écrire', async () => {
    await poseLot()
    expect(useWriteSlotStore.getState().replies[generatedKey(SCENE, 'lot-a')]).toBeDefined()
    let removed = false
    await act(async () => {
      removed = await useWriteSlotStore.getState().rejectReply('lot-a')
    })
    expect(removed).toBe(true)
    expect(node('lot-a')).toBeUndefined()
    expect(startChoices()[0].targetNode).toBeUndefined()
    expect(useWriteSlotStore.getState().replies[generatedKey(SCENE, 'lot-a')]).toBeUndefined()
  })

  it('rejectReply refusé par le serveur : rien ne part', async () => {
    await poseLot()
    vi.mocked(rejectNodeApi).mockRejectedValueOnce(new Error('500'))
    let removed = true
    await act(async () => {
      removed = await useWriteSlotStore.getState().rejectReply('lot-a')
    })
    expect(removed).toBe(false)
    expect(node('lot-a')?.data?.status).toBe('pending')
    expect(useWriteSlotStore.getState().replies[generatedKey(SCENE, 'lot-a')]).toBeDefined()
  })
})
