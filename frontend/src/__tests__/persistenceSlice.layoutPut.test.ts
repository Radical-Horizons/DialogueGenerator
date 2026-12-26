/**
 * La disposition ne part au serveur que si elle diffère de celle qu'il tient ; au moindre doute
 * (envoi en vol, échoué ou croisé, document remplacé ailleurs), elle repart.
 */
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as documentsAPI from '../api/documents'
import { useAuthStore } from '../store/authStore'
import { useGraphStore } from '../store/graphStore'
import * as journal from '../utils/graphJournal'

vi.mock('../api/documents', () => ({
  getDocument: vi.fn(),
  getLayout: vi.fn(),
  putDocument: vi.fn(),
  putLayout: vi.fn(),
  putDocumentKeepalive: vi.fn(),
  putLayoutKeepalive: vi.fn(),
}))
vi.mock('../api/graph', () => ({ validateGraph: vi.fn().mockResolvedValue({ errors: [], warnings: [] }) }))

const DOC_ID = 'scene-a'
const JOURNAL_KEY = { userId: 'ana', documentId: DOC_ID }
const HOME = { x: 520, y: 0 }
const MOVED = { x: 900, y: 80 }

const state = () => useGraphStore.getState()
const type = (line: string) => state().updateNode('START', { data: { ...state().nodes[0].data, line } })
const move = (position: { x: number; y: number }) => state().updateNodePosition('node-a', position)
const sentPositions = (put: typeof documentsAPI.putLayout | typeof documentsAPI.putLayoutKeepalive) =>
  vi.mocked(put).mock.calls.map(([, body]) => (body.layout.nodesLR as Record<string, unknown>)['node-a'])

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => (resolve = done))
  return { promise, resolve }
}

async function open(nodesLR: Record<string, { x: number; y: number }> = { START: { x: 0, y: 0 }, 'node-a': HOME }) {
  vi.mocked(documentsAPI.getLayout).mockResolvedValue({ layout: { nodes: {}, nodesLR }, revision: 1 })
  state().incrementLoadSeq()
  await state().loadDialogueByDocumentId(DOC_ID)
}

beforeEach(async () => {
  await journal.resetGraphJournalForTests()
  vi.stubGlobal('indexedDB', new IDBFactory())
  vi.clearAllMocks()
  state().resetGraph()
  useAuthStore.setState({ user: { id: 'ana', username: 'ana', role: 'writer', is_active: true } })
  vi.mocked(documentsAPI.getDocument).mockResolvedValue({
    document: {
      schemaVersion: '1.2.0',
      nodes: [
        { id: 'START', speaker: 'Korga', line: '« Entre. »', nextNode: 'node-a' },
        { id: 'node-a', speaker: 'Korga', line: '« Assieds-toi. »' },
      ],
    },
    schemaVersion: '1.2.0',
    revision: 3,
  })
  vi.mocked(documentsAPI.putDocument).mockResolvedValue({ revision: 4 })
  vi.mocked(documentsAPI.putLayout).mockResolvedValue({ revision: 2 })
  vi.mocked(documentsAPI.putDocumentKeepalive).mockResolvedValue({ revision: 5 })
  vi.mocked(documentsAPI.putLayoutKeepalive).mockResolvedValue({ revision: 3 })
})

afterEach(async () => {
  await journal.resetGraphJournalForTests()
  vi.unstubAllGlobals()
})

describe('PUT de la disposition', () => {
  it.each([
    ['enregistrement ordinaire', undefined],
    ['départ de la page', { keepalive: true }],
  ])('une frappe n’envoie que le document, et le journal est acquitté (%s)', async (_label, options) => {
    await open()
    type('« Entre donc. »')
    await state().saveDialogue(options)

    const documentPuts = [documentsAPI.putDocument, documentsAPI.putDocumentKeepalive]
    expect(documentPuts.flatMap((put) => vi.mocked(put).mock.calls)).toHaveLength(1)
    expect(documentsAPI.putLayout).not.toHaveBeenCalled()
    expect(documentsAPI.putLayoutKeepalive).not.toHaveBeenCalled()
    expect(await journal.readJournalEntry(JOURNAL_KEY)).toBeNull()
    expect(state()).toMatchObject({ hasUnsavedChanges: false, isSaving: false, layoutRevision: 1 })
    expect(state().lastSavedAt).not.toBeNull()
  })

  it('une carte déplacée part une fois, la frappe suivante ne la renvoie pas', async () => {
    await open()
    move(MOVED)
    await state().saveDialogue()
    expect(sentPositions(documentsAPI.putLayout)).toEqual([MOVED])
    expect(state().layoutRevision).toBe(2)

    type('« Entre donc. »')
    await state().saveDialogue()
    expect(documentsAPI.putLayout).toHaveBeenCalledTimes(1)
  })

  it('un cycle marqué intentionnel, gardé avec la disposition, part aussi', async () => {
    await open()
    state().markCycleAsIntentional('cycle-1')
    await state().saveDialogue()
    expect(vi.mocked(documentsAPI.putLayout).mock.calls[0][1].layout.intentionalCycleIds).toEqual(['cycle-1'])
  })

  it('un envoi échoué garde le journal, et même la position d’avant repart ensuite', async () => {
    await open()
    move(MOVED)
    vi.mocked(documentsAPI.putLayout).mockRejectedValueOnce(new Error('Network Error'))
    await expect(state().saveDialogue()).rejects.toThrow()
    expect(await journal.readJournalEntry(JOURNAL_KEY)).not.toBeNull()

    move(HOME)
    await state().saveDialogue()
    expect(sentPositions(documentsAPI.putLayout)).toEqual([MOVED, HOME])
    expect(await journal.readJournalEntry(JOURNAL_KEY)).toBeNull()
  })

  it('une carte remise en place pendant l’envoi repart à sa place d’origine', async () => {
    await open()
    move(MOVED)
    const inFlight = deferred<{ revision: number }>()
    vi.mocked(documentsAPI.putLayout).mockReturnValueOnce(inFlight.promise as never)
    const saving = state().saveDialogue()
    await vi.waitFor(() => expect(documentsAPI.putLayout).toHaveBeenCalledTimes(1))
    move(HOME)
    inFlight.resolve({ revision: 2 })
    await saving

    await state().saveDialogue()
    expect(sentPositions(documentsAPI.putLayout)).toEqual([MOVED, HOME])
  })

  it('deux envois croisés : le départ de la page envoie la sienne, et la suivante lève le doute', async () => {
    await open()
    move(MOVED)
    const inFlight = deferred<{ revision: number }>()
    vi.mocked(documentsAPI.putLayout).mockReturnValueOnce(inFlight.promise as never)
    const saving = state().saveDialogue()
    await vi.waitFor(() => expect(documentsAPI.putLayout).toHaveBeenCalledTimes(1))
    move(HOME)
    await state().saveDialogue({ keepalive: true })
    expect(sentPositions(documentsAPI.putLayoutKeepalive)).toEqual([HOME])
    expect(vi.mocked(documentsAPI.putLayoutKeepalive).mock.calls[0][1].revision).toBe(2)
    inFlight.resolve({ revision: 2 })
    await saving

    type('« Entre donc. »')
    await state().saveDialogue()
    expect(sentPositions(documentsAPI.putLayout)).toEqual([MOVED, HOME])
    type('« Entre vite. »')
    await state().saveDialogue()
    expect(documentsAPI.putLayout).toHaveBeenCalledTimes(2)
  })

  it('deux envois croisés, le dernier parti revenu en dernier : le doute reste, la suivante repart', async () => {
    await open()
    move(MOVED)
    const [first, second] = [deferred<{ revision: number }>(), deferred<{ revision: number }>()]
    vi.mocked(documentsAPI.putLayout).mockReturnValueOnce(first.promise as never)
    vi.mocked(documentsAPI.putLayoutKeepalive).mockReturnValueOnce(second.promise as never)
    const saving = state().saveDialogue()
    await vi.waitFor(() => expect(documentsAPI.putLayout).toHaveBeenCalledTimes(1))
    move(HOME)
    const leaving = state().saveDialogue({ keepalive: true })
    first.resolve({ revision: 2 })
    second.resolve({ revision: 3 })
    await Promise.all([saving, leaving])

    type('« Entre donc. »')
    await state().saveDialogue()
    expect(sentPositions(documentsAPI.putLayout)).toEqual([MOVED, HOME])
  })

  it('envoi terminé pendant que la scène se relit : la disposition lue est peut-être celle d’avant, elle repart', async () => {
    await open()
    const reading = deferred<{ layout: Record<string, unknown>; revision: number }>()
    vi.mocked(documentsAPI.getLayout).mockReturnValueOnce(reading.promise as never)
    const loading = state().loadDialogueByDocumentId(DOC_ID)
    move(MOVED)
    await state().saveDialogue({ keepalive: true })
    expect(sentPositions(documentsAPI.putLayoutKeepalive)).toEqual([MOVED])
    reading.resolve({ layout: { nodes: {}, nodesLR: { START: { x: 0, y: 0 }, 'node-a': HOME } }, revision: 1 })
    await loading

    type('« Entre donc. »')
    await state().saveDialogue()
    expect(sentPositions(documentsAPI.putLayout)).toEqual([HOME])
  })

  it('autre scène ouverte pendant l’envoi : sa disposition acquittée reste la sienne', async () => {
    await open()
    move(MOVED)
    const inFlight = deferred<{ revision: number }>()
    vi.mocked(documentsAPI.putLayout).mockReturnValueOnce(inFlight.promise as never)
    const saving = state().saveDialogue()
    await vi.waitFor(() => expect(documentsAPI.putLayout).toHaveBeenCalledTimes(1))
    state().incrementLoadSeq()
    await state().loadDialogueByDocumentId('scene-b')
    const { acknowledgedLayout, acknowledgedScene } = state()
    inFlight.resolve({ revision: 2 })
    await saving
    expect([state().acknowledgedLayout, state().acknowledgedScene]).toEqual([acknowledgedLayout, acknowledgedScene])
  })

  it('carte enregistrée ici puis déplacée ailleurs : celle d’ailleurs l’emporte', async () => {
    await open()
    move(MOVED)
    await state().saveDialogue()
    type('« Entre donc. »')
    vi.mocked(documentsAPI.getLayout).mockResolvedValue({
      layout: { nodes: {}, nodesLR: { START: { x: 0, y: 0 }, 'node-a': HOME } },
      revision: 6,
    })
    const { document } = await documentsAPI.getDocument(DOC_ID)
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(
      Object.assign(new Error('Conflit'), { response: { status: 409, data: { revision: 9, document } } }),
    )
    await state().saveDialogue()
    expect(state().nodes[1].position).toEqual(HOME)
    expect(sentPositions(documentsAPI.putLayout)).toEqual([MOVED])
  })

  it('scène modifiée ailleurs : la carte bougée là-bas y reste, celle bougée ici part', async () => {
    await open()
    move(MOVED)
    vi.mocked(documentsAPI.getLayout).mockResolvedValue({
      layout: { nodes: {}, nodesLR: { START: { x: 40, y: 40 }, 'node-a': HOME } },
      revision: 6,
    })
    const { document } = await documentsAPI.getDocument(DOC_ID)
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(
      Object.assign(new Error('Conflit'), { response: { status: 409, data: { revision: 9, document } } }),
    )
    await state().saveDialogue()

    const [, sent] = vi.mocked(documentsAPI.putLayout).mock.calls[0]
    expect(sent.revision).toBe(6)
    expect(sent.layout.nodesLR).toEqual({ START: { x: 40, y: 40 }, 'node-a': MOVED })
    expect(state().nodes.map((node) => node.position)).toEqual([{ x: 40, y: 40 }, MOVED])
  })

  it('première ouverture : la disposition calculée part, puis la frappe ne la renvoie pas', async () => {
    await open({})
    await vi.waitFor(() => expect(state().layoutRevision).toBe(2))
    expect(documentsAPI.putLayout).toHaveBeenCalledTimes(1)
    type('« Entre donc. »')
    await state().saveDialogue()
    expect(documentsAPI.putLayout).toHaveBeenCalledTimes(1)
  })

  it('première ouverture dont l’envoi échoue : la frappe suivante l’emporte', async () => {
    vi.mocked(documentsAPI.putLayout).mockRejectedValueOnce(new Error('Network Error'))
    await open({})
    type('« Entre donc. »')
    await state().saveDialogue()
    expect(documentsAPI.putLayout).toHaveBeenCalledTimes(2)
  })
})
