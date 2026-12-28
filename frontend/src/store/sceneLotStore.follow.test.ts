/**
 * Lot par emplacement, hors du chemin droit : suivi coupé ou remplacé, résultat payé que rien ne peut
 * poser, lancement, interruption et abandon refusés, aperçu dépassé. API espionnée, horloge simulée.
 */
import { act } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getBudget } from '../api/costs'
import { createGenerateNodeJob } from '../api/graphGenerationJobs'
import {
  abandonSceneLot,
  acknowledgeSceneLotResults,
  cancelSceneLot,
  getSceneLot,
  getSceneLotForDialogue,
  previewSceneLot,
  startSceneLot,
  type SceneLotJob,
} from '../api/sceneLots'
import { DOC, job, PREVIEW, SCENE, SLOTS } from '../testFixtures/sceneLot'
import { useAnnouncerStore } from './announcerStore'
import { useDrawerStore } from './drawerStore'
import { useGraphStore } from './graphStore'
import { useReceivedTextsStore } from './receivedTexts'
import { LOT_WILL_WRITE_MESSAGE } from './sceneLot/slotGuard'
import { useSceneLotStore } from './sceneLotStore'
import { TARGET_CHANGED_MESSAGE, writeSlotKey, type LotArrival, type LotArrivalOutcome, type WriteSlotTarget } from './writeSlot/model'
import { useWriteSlotStore } from './writeSlotStore'
import { loadScene } from '../testFixtures/loadScene'
import { apiRefusal, networkFailure } from '../testFixtures/apiErrors'

vi.mock('../api/sceneLots', () => ({
  previewSceneLot: vi.fn(),
  startSceneLot: vi.fn(),
  getSceneLot: vi.fn(),
  getSceneLotForDialogue: vi.fn(),
  cancelSceneLot: vi.fn(),
  abandonSceneLot: vi.fn(),
  acknowledgeSceneLotResults: vi.fn(),
}))
vi.mock('../api/costs', () => ({ getBudget: vi.fn() }))
vi.mock('../api/graphGenerationJobs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/graphGenerationJobs')>()),
  createGenerateNodeJob: vi.fn(),
}))
vi.mock('../api/documents', () => ({ getDocument: vi.fn(), getLayout: vi.fn(), putDocument: vi.fn(), putLayout: vi.fn() }))
vi.mock('./sceneProfileStore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./sceneProfileStore')>()),
  resolveSceneAuthorProfile: vi.fn().mockResolvedValue(undefined),
}))

const store = () => useSceneLotStore.getState()
const running = (overrides: Partial<SceneLotJob> = {}) => job({ status: 'running', results: {}, ...overrides })
const http = (status: number, code?: string, message?: string, details?: { job_id?: string }) => ({
  response: { status, data: { error: { code, message, details } } },
})
const wait = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))
const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((ok, ko) => {
    resolve = ok
    reject = ko
  })
  return { promise, resolve, reject }
}

const load = (doc: object = DOC, id = SCENE) => loadScene(doc, id)

/** La scène s'ouvre et relit ce lot. */
async function open(lot: SceneLotJob | null, options?: { readOnly?: boolean }) {
  vi.mocked(getSceneLotForDialogue).mockResolvedValue(lot)
  useSceneLotStore.setState({ dialogueId: null })
  await act(async () => void (await store().resumeForDialogue(SCENE, options)))
}

const applyLotArrival = useWriteSlotStore.getState().applyLotArrival
/** Pose remplacée : seul ce que le lot en fait est jugé ici. */
function stubPose(pose: (arrival: LotArrival) => Promise<LotArrivalOutcome>) {
  const spy = vi.fn(pose)
  useWriteSlotStore.setState({ applyLotArrival: spy })
  return spy
}

const target = (choiceIndex: number): WriteSlotTarget => ({ parentNodeId: 'START', choiceIndex, outcome: null, speaker: 'Grish' })
const refusalAt = async (choiceIndex: number) => {
  await act(async () => void (await useWriteSlotStore.getState().generate(target(choiceIndex))))
  return useWriteSlotStore.getState().blocked[writeSlotKey(SCENE, target(choiceIndex))]
}

beforeEach(async () => {
  vi.useFakeTimers()
  vi.resetAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.mocked(acknowledgeSceneLotResults).mockResolvedValue(undefined as never)
  vi.mocked(createGenerateNodeJob).mockRejectedValue(http(500))
  vi.mocked(previewSceneLot).mockResolvedValue(PREVIEW)
  vi.mocked(getBudget).mockResolvedValue({ quota: 20, amount: 1, percentage: 5, remaining: 19 } as never)
  localStorage.clear()
  useAnnouncerStore.setState({ announcements: [] })
  useReceivedTextsStore.getState().reload()
  store().reset()
  useWriteSlotStore.getState().reset()
  useWriteSlotStore.setState({ applyLotArrival })
  await load()
  useSceneLotStore.setState({ dialogueId: SCENE })
  useDrawerStore.getState().setAllowed('lot', true)
  useDrawerStore.getState().closeDrawer()
})

afterEach(() => {
  store().reset()
  useWriteSlotStore.setState({ applyLotArrival })
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('suivi du lot', () => {
  it('chaque relecture pose ce qui est arrivé ; le suivi s’arrête avec le lot', async () => {
    const pose = stubPose(async () => 'applied')
    await open(running())
    const { results } = job()
    vi.mocked(getSceneLot).mockResolvedValueOnce(running({ results: { 'START|0|-': results['START|0|-'] } }))
    await wait(800)
    expect(pose.mock.calls.map(([arrival]) => arrival.choiceKey)).toEqual(['c-a'])
    expect(acknowledgeSceneLotResults).toHaveBeenLastCalledWith('lot-1', ['START|0|-'])

    vi.mocked(getSceneLot).mockResolvedValue(job())
    await wait(800)
    expect(pose.mock.calls.map(([arrival]) => arrival.choiceKey)).toEqual(['c-a', 'c-b'])
    expect(acknowledgeSceneLotResults).toHaveBeenLastCalledWith('lot-1', ['START|1|-'])
    await wait(5000)
    expect(getSceneLot).toHaveBeenCalledTimes(2)
  })

  it('coupure passagère : le suivi reprend seul et n’en dit rien', async () => {
    await open(running())
    vi.mocked(getSceneLot).mockRejectedValueOnce(http(503)).mockResolvedValue(running({ current: 1 }))
    await wait(800)
    expect(store().pollError).toBeNull()
    await wait(1500 + 800)
    expect(store().job?.current).toBe(1)
  })

  it('refus définitif : le suivi s’arrête et le dit', async () => {
    await open(running())
    vi.mocked(getSceneLot).mockRejectedValue(http(404))
    await wait(800)
    expect(store().pollError).toBe("Lot introuvable : le serveur ne le garde qu'une heure. Relancer le lot.")
    await wait(10_000)
    expect(getSceneLot).toHaveBeenCalledTimes(1)
  })

  it('serveur absent trop longtemps : le suivi s’arrête et le dit', async () => {
    await open(running())
    vi.mocked(getSceneLot).mockRejectedValue(networkFailure())
    await wait(120_000)
    expect(getSceneLot).toHaveBeenCalledTimes(31)
    expect(store().pollError).toBe('Serveur injoignable. Vérifier la connexion, puis réessayer.')
  })

  it('scène quittée pendant une relecture : la réponse, bonne ou mauvaise, n’écrit rien', async () => {
    for (const settle of ['resolve', 'reject'] as const) {
      await open(running())
      const reading = deferred<SceneLotJob>()
      vi.mocked(getSceneLot).mockReturnValueOnce(reading.promise)
      await wait(800)
      vi.mocked(getSceneLotForDialogue).mockResolvedValue(null)
      await act(async () => void (await store().resumeForDialogue('autre')))
      if (settle === 'resolve') reading.resolve(running({ current: 1 }))
      else reading.reject(http(404))
      await wait()
      expect(store()).toMatchObject({ dialogueId: 'autre', job: null, pollError: null })
    }
  })

  it('scène quittée entre deux relectures : le lot n’est plus demandé', async () => {
    await open(running())
    await wait(500)
    vi.mocked(getSceneLotForDialogue).mockResolvedValue(null)
    await act(async () => void (await store().resumeForDialogue('autre')))
    await wait(5000)
    expect(getSceneLot).not.toHaveBeenCalled()
  })
})

describe('suivi en lecture seule', () => {
  it('l’avancement se lit, aucun résultat n’est posé', async () => {
    const pose = stubPose(async () => 'applied')
    await open(running(), { readOnly: true })
    vi.mocked(getSceneLot).mockResolvedValue(job())
    await wait(800)
    expect(store().job?.status).toBe('completed')
    expect(pose).not.toHaveBeenCalled()
  })
})

describe('résultat payé', () => {
  it('une issue de test se pose sous son issue', async () => {
    const pose = stubPose(async () => 'applied')
    const [slot] = SLOTS
    await open(job({
      slots: [{ ...slot, key: 'START|0|3', outcome_rank: 3 } as never],
      results: { 'START|0|3': { ...job().results['START|0|-'], key: 'START|0|3' } },
    }))
    expect(pose.mock.calls[0][0]).toMatchObject({ parentNodeId: 'START', choiceKey: 'c-a', outcome: 'critical-success' })
  })

  it('refusé par la pose, scène ouverte : gardé sans place, noté, et le lot continue', async () => {
    stubPose(async ({ choiceKey }) => {
      if (choiceKey === 'c-a') throw new Error('graphe')
      return 'applied'
    })
    await open(job())
    expect(useReceivedTextsStore.getState().texts).toMatchObject([
      { id: 'call-a', dialogueId: SCENE, reason: 'request', speaker: 'Grish', line: 'Réplique lot-a.', choices: ['Et ensuite ?'], costUsd: 0.01 },
    ])
    expect(acknowledgeSceneLotResults).toHaveBeenCalledWith('lot-1', ['START|0|-', 'START|1|-'])
  })

  it('scène changée pendant la pose : rien n’est gardé ni noté, il attend la réouverture', async () => {
    const pose = stubPose(async () => {
      await load(DOC, 'autre')
      throw new Error('scène partie')
    })
    await open(job())
    expect(pose).toHaveBeenCalledTimes(1)
    expect(useReceivedTextsStore.getState().texts).toEqual([])
    expect(acknowledgeSceneLotResults).not.toHaveBeenCalled()

    await load()
    const again = stubPose(async () => 'applied')
    await open(job())
    expect(again).toHaveBeenCalledTimes(2)
  })

  it('sans place et sans texte : noté, rien à garder', async () => {
    stubPose(async () => 'target')
    const lot = job()
    lot.results['START|0|-'].response = { node: { id: 'vide', line: ' ', choices: [{ text: '' }, null] } } as never
    lot.results['START|1|-'] = { key: 'START|1|-', status: 'ok', response: { node: { id: 'b', choices: [{ text: 'Partir.' }] } } } as never
    await open(lot)
    expect(useReceivedTextsStore.getState().texts).toMatchObject([
      { id: 'lot-1|START|1|-', reason: 'target', speaker: '', line: '', choices: ['Partir.'], costUsd: 0 },
    ])
    expect(acknowledgeSceneLotResults).toHaveBeenCalledWith('lot-1', ['START|0|-', 'START|1|-'])
  })

  it('accusé refusé : la pose tient et ne se refait pas', async () => {
    vi.mocked(acknowledgeSceneLotResults).mockRejectedValue(new Error('500'))
    const pose = stubPose(async () => 'applied')
    await open(job())
    await open(job())
    expect(pose).toHaveBeenCalledTimes(2)
    expect(console.error).toHaveBeenCalledWith('Lot : accusé de pose non enregistré', expect.any(Error))
  })

  it('la marque « Avant un lot » n’est demandée que jusqu’à la première pose', async () => {
    const asked: boolean[] = []
    stubPose(async ({ onFirstPose }) => {
      asked.push(onFirstPose !== undefined)
      onFirstPose?.()
      return 'applied'
    })
    await open(job())
    expect(asked).toEqual([true, false])
  })
})

describe('suites que le lot va écrire', () => {
  it('lot en cours : refusées une à une ; reçu mais pas posé aussi ; une fois posé, plus de refus', async () => {
    const { results } = job()
    stubPose(async () => 'closed')
    await open(running({ results: { 'START|0|-': results['START|0|-'] } }))
    expect(await refusalAt(0)).toBe(LOT_WILL_WRITE_MESSAGE)
    expect(await refusalAt(1)).toBe(LOT_WILL_WRITE_MESSAGE)

    vi.mocked(getSceneLot).mockResolvedValue(running({ results: { 'START|0|-': { ...results['START|0|-'], applied: true } } }))
    await wait(800)
    useWriteSlotStore.setState({ blocked: {} })
    expect(await refusalAt(0)).not.toBe(LOT_WILL_WRITE_MESSAGE)
    expect(await refusalAt(1)).toBe(LOT_WILL_WRITE_MESSAGE)
  })

  it('lot interrompu : seul l’appel déjà parti retient sa suite ; arrivé, les refus tombent', async () => {
    await open(job({ status: 'cancelled', results: {}, busy: true, detail: 'START|1|-' }))
    expect(await refusalAt(1)).toBe(LOT_WILL_WRITE_MESSAGE)
    expect(await refusalAt(0)).not.toBe(LOT_WILL_WRITE_MESSAGE)
    vi.mocked(getSceneLot).mockResolvedValue(job({ status: 'cancelled', results: {}, busy: false }))
    await wait(800)
    expect(Object.values(useWriteSlotStore.getState().blocked)).not.toContain(LOT_WILL_WRITE_MESSAGE)
  })

  describe('demandées avant que le lot soit lu', () => {
    const slot = () => useWriteSlotStore.getState()
    const key = writeSlotKey(SCENE, target(0))
    const ask = () => act(async () => void slot().generate(target(0)))

    /** Scène ouverte, lot en cours de lecture ; `finish` rend sa réponse. */
    async function openReading() {
      const answer = deferred<SceneLotJob | null>()
      vi.mocked(getSceneLotForDialogue).mockReturnValueOnce(answer.promise).mockResolvedValue(null)
      const reading = store().resumeForDialogue(SCENE)
      await wait()
      return async (lot: SceneLotJob | null) => {
        answer.resolve(lot)
        await act(async () => void (await reading))
        await wait()
      }
    }

    it('retenue, puis lancée une seule fois à la fin de la lecture, avec la consigne écrite', async () => {
      const finish = await openReading()
      slot().setInstructions(key, 'Il refuse.')
      await ask()
      await ask()
      expect(slot().held).toEqual({ [key]: true })
      expect(slot().blocked).toEqual({})
      expect(createGenerateNodeJob).not.toHaveBeenCalled()

      await finish(null)
      expect(slot().held).toEqual({})
      expect(createGenerateNodeJob).toHaveBeenCalledTimes(1)
      expect(vi.mocked(createGenerateNodeJob).mock.calls[0][0]).toMatchObject({ user_instructions: 'Il refuse.' })
    })

    it('une coupure passagère prolonge l’attente ; une lecture refusée pour de bon la finit, sans lot', async () => {
      vi.mocked(getSceneLotForDialogue).mockRejectedValueOnce(http(503)).mockRejectedValue(http(403))
      const reading = store().resumeForDialogue(SCENE)
      await wait()
      await ask()
      await wait(1400)
      expect(slot().held).toEqual({ [key]: true })
      expect(createGenerateNodeJob).not.toHaveBeenCalled()
      await wait(100)
      await reading
      await wait()
      expect(getSceneLotForDialogue).toHaveBeenCalledTimes(2)
      expect(createGenerateNodeJob).toHaveBeenCalledTimes(1)
    })

    it('le lot lu écrit cette suite : refusée, jamais payée deux fois', async () => {
      const finish = await openReading()
      await ask()
      await finish(running())
      expect(createGenerateNodeJob).not.toHaveBeenCalled()
      expect(slot().held).toEqual({})
      expect(slot().blocked[key]).toBe(LOT_WILL_WRITE_MESSAGE)
    })

    it('annulée : rien ne part ; redemandée pendant la même lecture : un seul appel', async () => {
      const finish = await openReading()
      await ask()
      act(() => slot().cancelHeld(key))
      expect(slot().held).toEqual({})
      await ask()
      act(() => slot().cancelHeld(key))
      await ask()
      await finish(null)
      expect(createGenerateNodeJob).toHaveBeenCalledTimes(1)
    })

    it('annulée pour de bon : la fin de la lecture ne lance rien', async () => {
      const finish = await openReading()
      await ask()
      act(() => slot().cancelHeld(key))
      await finish(null)
      expect(createGenerateNodeJob).not.toHaveBeenCalled()
    })

    it('scène quittée ou réponse changée entre-temps : rien ne part', async () => {
      const finish = await openReading()
      await ask()
      await load(DOC, 'autre')
      await finish(null)
      expect(createGenerateNodeJob).not.toHaveBeenCalled()

      await load()
      const finishAgain = await openReading()
      await ask()
      act(() => useGraphStore.getState().removeChoice('START', 'c-a'))
      await finishAgain(null)
      expect(createGenerateNodeJob).not.toHaveBeenCalled()
      expect(slot().blocked[key]).toBe(TARGET_CHANGED_MESSAGE)
      expect(useAnnouncerStore.getState().announcements.at(-1)?.message).toBe(TARGET_CHANGED_MESSAGE)
    })
  })

  it('scène quittée pendant la lecture : le lot lu n’est pas adopté, et une coupure ne se retente pas', async () => {
    const reading = deferred<SceneLotJob | null>()
    vi.mocked(getSceneLotForDialogue).mockReturnValueOnce(reading.promise).mockResolvedValue(null)
    const first = store().resumeForDialogue(SCENE)
    await act(async () => void (await store().resumeForDialogue('autre')))
    reading.resolve(running())
    await act(async () => void (await first))
    expect(store()).toMatchObject({ dialogueId: 'autre', job: null })

    const cut = deferred<SceneLotJob | null>()
    vi.mocked(getSceneLotForDialogue).mockReturnValueOnce(cut.promise)
    const second = store().resumeForDialogue(SCENE)
    await act(async () => void (await store().resumeForDialogue('autre')))
    vi.mocked(getSceneLotForDialogue).mockClear()
    cut.reject(new Error('réseau'))
    await act(async () => void (await second))
    await wait(5000)
    expect(getSceneLotForDialogue).not.toHaveBeenCalled()
  })
})

describe('aperçu', () => {
  it('seules les répliques qui ont une suite à écrire partent ; une issue ouverte suffit', async () => {
    await load({
      schemaVersion: '1.1.0',
      nodes: [
        { id: 'START', line: 'a', choices: [{ choiceId: '1', text: 'x', targetNode: 'T1' }, { choiceId: '2', text: 'y', targetNode: 'T2' }, { choiceId: '3', text: 'z', targetNode: 'FIN' }] },
        { id: 'T1', line: 'b', choices: [{ choiceId: '4', text: 'x', test: 'Force:12', testSuccessNode: 'FIN' }] },
        {
          id: 'T2',
          line: 'c',
          choices: [
            {
              choiceId: '5', text: 'x', test: 'Force:12',
              testCriticalFailureNode: 'FIN', testFailureNode: 'FIN', testSuccessNode: 'FIN', testCriticalSuccessNode: 'FIN',
            },
          ],
        },
        { id: 'FIN', line: 'd', choices: [{ choiceId: '6', text: 'x', targetNode: 'END', intendedEnd: true }] },
      ],
    })
    await act(async () => void (await store().refreshPreview()))
    expect(vi.mocked(previewSceneLot).mock.calls[0][0].parents.map((p) => p.parent_node_id)).toEqual(['T1'])
  })

  it('profondeur : envoyée pour la scène et le niveau, éteinte en passant à une portée ancrée', async () => {
    const depths = () => vi.mocked(previewSceneLot).mock.lastCall?.[0].filters.max_depth
    store().setAnchor({ parentNodeId: 'START', choiceIndex: 0 })
    store().setSettings({ depthOn: true, depth: 3 })
    await wait()
    expect(depths()).toBe(3)
    store().setSettings({ scope: 'node' })
    await wait()
    expect(depths()).toBeNull()
    expect(store().settings.depthOn).toBe(false)
  })

  it.each(['resolve', 'reject'] as const)('demandes qui se croisent : la dernière seule s’affiche (%s)', async (settle) => {
    const first = deferred<typeof PREVIEW>()
    const second = deferred<typeof PREVIEW>()
    vi.mocked(previewSceneLot).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    void store().refreshPreview()
    void store().refreshPreview()
    await wait()
    if (settle === 'resolve') first.resolve(PREVIEW)
    else first.reject(http(500, undefined, 'dépassé'))
    await wait()
    expect(store()).toMatchObject({ preview: null, previewLoading: true, previewError: null })
    second.resolve({ ...PREVIEW, prompt_tokens: 7 })
    await wait()
    expect(store()).toMatchObject({ previewLoading: false, previewError: null })
    expect(store().preview?.prompt_tokens).toBe(7)
  })

  it('aperçu refusé : la raison du serveur s’affiche', async () => {
    vi.mocked(previewSceneLot).mockRejectedValue(http(422, 'VALIDATION', 'Contexte trop long'))
    await act(async () => void (await store().refreshPreview()))
    expect(store()).toMatchObject({ previewLoading: false, previewError: 'Estimation indisponible : contexte trop long.' })
  })

  it('l’ancre ne relance l’aperçu que tiroir ouvert, en réglage, et si elle change', async () => {
    store().setAnchor({ parentNodeId: 'START', choiceIndex: 0 })
    await wait()
    expect(previewSceneLot).not.toHaveBeenCalled()
    act(() => void useDrawerStore.getState().openDrawer({ kind: 'lot' }))
    await wait()
    expect(previewSceneLot).toHaveBeenCalledTimes(1)
    store().setAnchor({ parentNodeId: 'START', choiceIndex: 0 })
    await wait()
    expect(previewSceneLot).toHaveBeenCalledTimes(1)
    store().setAnchor({ parentNodeId: 'START', choiceIndex: 1 })
    await wait()
    expect(previewSceneLot).toHaveBeenCalledTimes(2)
    useSceneLotStore.setState({ job: running() })
    store().setAnchor(null)
    await wait()
    expect(previewSceneLot).toHaveBeenCalledTimes(2)
    store().setMarksVisible(false)
    expect(store().marksVisible).toBe(false)
  })
})

describe('génération isolée, tiroir en réglage', () => {
  it('une suite qui part puis finit change ce que le lot peut écrire : l’aperçu suit', async () => {
    act(() => void useDrawerStore.getState().openDrawer({ kind: 'lot' }))
    await wait()
    vi.mocked(previewSceneLot).mockClear()
    const starting = deferred<never>()
    vi.mocked(createGenerateNodeJob).mockReturnValue(starting.promise)
    const generating = useWriteSlotStore.getState().generate(target(0))
    await wait()
    expect(previewSceneLot).toHaveBeenCalledTimes(1)
    expect(vi.mocked(previewSceneLot).mock.lastCall?.[0].busy_slots).toHaveLength(1)
    starting.reject(http(500))
    await act(async () => void (await generating))
    await wait()
    expect(vi.mocked(previewSceneLot).mock.lastCall?.[0].busy_slots).toEqual([])
  })
})

describe('lancer', () => {
  const launch = () => act(async () => void (await store().launch()))
  beforeEach(() => useSceneLotStore.setState({ preview: PREVIEW }))

  it.each<[string, Parameters<typeof useSceneLotStore.setState>[0]]>([
    ['sans aperçu', { preview: null }],
    ['aperçu sans suite', { preview: { ...PREVIEW, slots: [] } }],
    ['lecture seule', { readOnly: true }],
    ['déjà en train de partir', { launching: true }],
    ['lot déjà là', { job: job() }],
    ['aucune scène', { dialogueId: null }],
  ])('%s : rien ne part', async (_name, state) => {
    useSceneLotStore.setState(state)
    await launch()
    expect(startSceneLot).not.toHaveBeenCalled()
  })

  it('suites réclamées dès le départ, libres si le serveur refuse', async () => {
    const starting = deferred<SceneLotJob>()
    vi.mocked(startSceneLot).mockReturnValue(starting.promise)
    const launched = store().launch()
    await wait()
    expect(store().launching).toBe(true)
    expect(await refusalAt(0)).toBe(LOT_WILL_WRITE_MESSAGE)
    starting.reject(http(500, undefined, 'Serveur en panne'))
    await act(async () => void (await launched))
    expect(store()).toMatchObject({ launching: false, launchError: { message: 'Serveur en panne' }, job: null })
    expect(useWriteSlotStore.getState().blocked).toEqual({})
    expect(previewSceneLot).not.toHaveBeenCalled()
  })

  it.each(['resolve', 'reject'] as const)('scène quittée avant la réponse (%s) : rien n’en paraît dans l’autre', async (settle) => {
    const starting = deferred<SceneLotJob>()
    vi.mocked(startSceneLot).mockReturnValue(starting.promise)
    const launched = store().launch()
    await wait()
    vi.mocked(getSceneLotForDialogue).mockResolvedValue(null)
    await act(async () => void (await store().resumeForDialogue('autre')))
    useSceneLotStore.setState({ launching: true })
    if (settle === 'resolve') starting.resolve(running())
    else starting.reject(http(422, 'VALIDATION', 'La scène a changé'))
    await act(async () => void (await launched))
    expect(store()).toMatchObject({ dialogueId: 'autre', job: null, launchError: null, launching: true })
    expect(previewSceneLot).not.toHaveBeenCalled()
  })

  it('422 : l’aperçu ne vaut plus, il est relu', async () => {
    vi.mocked(startSceneLot).mockRejectedValue(http(422, 'VALIDATION', 'La scène a changé'))
    await launch()
    await wait()
    expect(store().launchError).toEqual({ message: 'La scène a changé' })
    expect(previewSceneLot).toHaveBeenCalledTimes(1)
  })

  it('quota sous le plafond, ou budget illisible : la raison du serveur suffit', async () => {
    vi.mocked(startSceneLot).mockRejectedValue(http(429, 'QUOTA_EXCEEDED', 'Quota'))
    await launch()
    expect(store().launchError).toEqual({ message: 'Quota', budgetQuota: undefined })
    vi.mocked(getBudget).mockRejectedValue(new Error('réseau'))
    await launch()
    expect(store().launchError).toEqual({ message: 'Quota', budgetQuota: undefined })
  })

  it.each(['SCENE_LOT_EXISTS', 'JOB_ALREADY_RUNNING'])('409 %s, lot illisible : l’erreur de lecture se dit', async (code) => {
    vi.mocked(startSceneLot).mockRejectedValue(http(409, code, 'déjà', { job_id: 'lot-1' }))
    vi.mocked(getSceneLot).mockRejectedValue(apiRefusal('Lecture impossible'))
    await launch()
    expect(store()).toMatchObject({ launching: false, job: null, launchError: { message: 'Lecture impossible' } })
  })

  it('409 JOB_ALREADY_RUNNING sans identifiant ni lot suivi : la raison du serveur', async () => {
    vi.mocked(startSceneLot).mockRejectedValue(http(409, 'JOB_ALREADY_RUNNING', 'Déjà en cours'))
    await launch()
    expect(getSceneLot).not.toHaveBeenCalled()
    expect(store().launchError).toEqual({ message: 'Déjà en cours' })
  })
})

describe('interrompre et abandonner', () => {
  it('interrompre : le lot rendu par le serveur, ou sa raison ; rien hors d’un lot en cours', async () => {
    useSceneLotStore.setState({ job: job() })
    await act(async () => void (await store().cancel()))
    expect(cancelSceneLot).not.toHaveBeenCalled()

    useSceneLotStore.setState({ job: running() })
    vi.mocked(cancelSceneLot).mockRejectedValueOnce(networkFailure())
    await act(async () => void (await store().cancel()))
    expect(store()).toMatchObject({ pollError: 'Lot non interrompu : serveur injoignable.', job: { status: 'running' } })
    vi.mocked(cancelSceneLot).mockResolvedValue(job({ status: 'cancelled' }))
    await act(async () => void (await store().cancel()))
    expect(store().job?.status).toBe('cancelled')
  })

  it('abandonner pendant une relecture : la réponse qui arrive ne remet pas le lot, et il n’est plus demandé', async () => {
    await open(running())
    const reading = deferred<SceneLotJob>()
    const late = running({ current: 1 })
    vi.mocked(getSceneLot).mockReturnValueOnce(reading.promise).mockResolvedValue(late)
    await wait(800)
    vi.mocked(cancelSceneLot).mockResolvedValue(job({ status: 'cancelled', results: {} }))
    await act(async () => void (await store().cancel()))
    vi.mocked(abandonSceneLot).mockResolvedValue(undefined as never)
    await act(async () => void (await store().abandon()))
    reading.resolve(late)
    await wait(5000)
    expect(store()).toMatchObject({ job: null, pollError: null })
    expect(getSceneLot).toHaveBeenCalledTimes(1)
  })

  it('abandonner : la revue se vide, l’aperçu est relu ; refusé, tout reste', async () => {
    const stopped = job({ status: 'cancelled' })
    useSceneLotStore.setState({ job: stopped, reviewOpen: true, reviewCurrent: 'START|0|-', reviewRejected: new Set(['START|1|-']) })
    vi.mocked(abandonSceneLot).mockRejectedValueOnce(networkFailure())
    await act(async () => void (await store().abandon()))
    expect(store()).toMatchObject({ pollError: 'Lot non abandonné : serveur injoignable.', job: stopped, reviewOpen: true })

    vi.mocked(abandonSceneLot).mockResolvedValue(undefined as never)
    await act(async () => void (await store().abandon()))
    await wait()
    expect(store()).toMatchObject({ job: null, pollError: null, launchError: null, reviewOpen: false, reviewCurrent: null, preview: PREVIEW })
    expect(store().reviewRejected.size).toBe(0)
  })

  it('scène quittée avant la réponse : l’autre scène n’en voit rien', async () => {
    const quit = async (gesture: 'cancel' | 'abandon', settle: () => void) => {
      useSceneLotStore.setState({ dialogueId: SCENE, job: gesture === 'cancel' ? running() : job({ status: 'cancelled' }) })
      const done = store()[gesture]()
      useSceneLotStore.setState({ dialogueId: 'autre', job: null, pollError: null })
      settle()
      await act(async () => void (await done))
      expect(store()).toMatchObject({ dialogueId: 'autre', job: null, pollError: null })
      expect(previewSceneLot).not.toHaveBeenCalled()
    }
    for (const gesture of ['cancel', 'abandon'] as const) {
      const api = vi.mocked(gesture === 'cancel' ? cancelSceneLot : abandonSceneLot) as ReturnType<typeof vi.fn>
      const ok = deferred<unknown>()
      api.mockReturnValueOnce(ok.promise)
      await quit(gesture, () => ok.resolve(running()))
      const ko = deferred<unknown>()
      api.mockReturnValueOnce(ko.promise)
      await quit(gesture, () => ko.reject(new Error('Refusé')))
    }
  })
})

describe('revue en série', () => {
  it('rien à valider : ouverte sans ligne courante ; la ligne se choisit', () => {
    useSceneLotStore.setState({ job: job({ slots: SLOTS, results: {} }) })
    store().openReview()
    expect(store()).toMatchObject({ reviewOpen: true, reviewCurrent: null })
    store().setReviewCurrent('START|1|-')
    expect(store().reviewCurrent).toBe('START|1|-')
  })
})

describe('annonces au lecteur d’écran', () => {
  const said = () => useAnnouncerStore.getState().announcements.map(({ message }) => message)

  it('lot suivi : sa fin se dit une fois, avec les répliques posées ; les arrivées une à une, non', async () => {
    await open(running())
    vi.mocked(getSceneLot).mockResolvedValueOnce(running({ results: { 'START|0|-': job().results['START|0|-'] }, current: 1 }))
    await wait(800)
    expect(said()).toEqual([])
    vi.mocked(getSceneLot).mockResolvedValue(job())
    await wait(800)
    await wait(5000)
    expect(said()).toEqual(['Lot terminé : 2 suites sur 2, 2 à valider'])
  })

  it('une suite en erreur se compte', async () => {
    await open(running())
    const { results } = job()
    vi.mocked(getSceneLot).mockResolvedValue(
      job({ results: { ...results, 'START|1|-': { key: 'START|1|-', status: 'error', error: 'Refus' } as never } }),
    )
    await wait(800)
    expect(said()).toEqual(['Lot terminé : 1 suite sur 2, 1 en erreur, 1 à valider'])
  })

  it('interrompu : le nombre écrit et la raison, une seule fois', async () => {
    await open(running())
    const cancelled = running({ status: 'cancelled', cancelled: true, current: 0 })
    vi.mocked(cancelSceneLot).mockResolvedValue(cancelled)
    vi.mocked(getSceneLot).mockResolvedValue(cancelled)
    await act(async () => void (await store().cancel()))
    await wait(5000)
    expect(said()).toHaveLength(1)
    expect(said()[0]).toMatch(/^Lot interrompu : 0 suite sur 2, \S/)
  })

  it('interrompu pendant la pose d’une réplique : une seule fois', async () => {
    const placed = deferred<LotArrivalOutcome>()
    stubPose(() => placed.promise)
    await open(running())
    vi.mocked(getSceneLot).mockResolvedValueOnce(running({ results: { 'START|0|-': job().results['START|0|-'] }, current: 1 }))
    await wait(800)
    const cancelled = running({ status: 'cancelled', cancelled: true, current: 0 })
    vi.mocked(cancelSceneLot).mockResolvedValue(cancelled)
    vi.mocked(getSceneLot).mockResolvedValue(cancelled)
    await act(async () => void (await store().cancel()))
    await act(async () => placed.resolve('applied'))
    await wait(5000)
    expect(said()).toHaveLength(1)
  })

  it('lot déjà fini à l’ouverture de la scène : rien ; suivi perdu : la raison', async () => {
    await open(job())
    await wait(800)
    expect(said()).toEqual([])
    await open(running())
    vi.mocked(getSceneLot).mockRejectedValue(http(404))
    await wait(800)
    expect(said()).toEqual(["Lot introuvable : le serveur ne le garde qu'une heure. Relancer le lot."])
  })
})
