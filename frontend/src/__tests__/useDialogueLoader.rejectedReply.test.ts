/**
 * Une réplique rejetée ou supprimée part au serveur même si le premier envoi échoue, et même si elle
 * était la seule de la scène. Les stores sont les vrais ; seules les API sont simulées.
 */
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useDialogueLoader } from '../hooks/useDialogueLoader'
import { useGraphStore } from '../store/graphStore'
import * as documentsAPI from '../api/documents'
import * as graphAPI from '../api/graph'
import { markNodeDeleted, restoreNodeCalls } from '../api/llmUsage'
import { loadScene } from '../testFixtures/loadScene'

vi.mock('../api/documents', () => ({
  getDocument: vi.fn(),
  getLayout: vi.fn(),
  putDocument: vi.fn(),
  putLayout: vi.fn(),
}))
vi.mock('../api/graph', () => ({ validateGraph: vi.fn() }))
vi.mock('../api/llmUsage', () => ({ markNodeDeleted: vi.fn(), restoreNodeCalls: vi.fn() }))
vi.mock('../utils/graphJournal', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/graphJournal')>()),
  writeJournalEntry: vi.fn().mockResolvedValue(undefined),
  acknowledgeJournal: vi.fn().mockResolvedValue(undefined),
  readJournalEntry: vi.fn().mockResolvedValue(null),
  discardJournal: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('../store/toastStore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../store/toastStore')>()),
  toastManager: { show: vi.fn(), remove: vi.fn() },
}))

const SCENE = 'forge'
const outage = () => Object.assign(new Error('Unavailable'), { response: { status: 500 } })
const state = () => useGraphStore.getState()
const pending = (id: string) => ({ id, speaker: 'PNJ', line: `Réplique ${id}`, status: 'pending' })
/** Ids des répliques de chaque document envoyé. */
const sentIds = () =>
  vi.mocked(documentsAPI.putDocument).mock.calls.map(([, body]) =>
    (body.document.nodes as Array<{ id: string }>).map(({ id }) => id),
  )

async function openScene(ids: string[]) {
  await loadScene({ schemaVersion: '1.1.0', nodes: ids.map(pending) }, SCENE)
  vi.useFakeTimers()
  return renderHook(() => useDialogueLoader(vi.fn(), null))
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

describe('réplique retirée pendant une panne du serveur', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    state().resetGraph()
    useGraphStore.setState({ rejectedReplies: {} })
    vi.mocked(documentsAPI.putDocument).mockResolvedValue({ revision: 2 })
    vi.mocked(documentsAPI.putLayout).mockResolvedValue({ revision: 2 })
    vi.mocked(graphAPI.validateGraph).mockResolvedValue({ errors: [], warnings: [], valid: true })
    vi.mocked(markNodeDeleted).mockResolvedValue(['call-1'])
    vi.mocked(restoreNodeCalls).mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it.each([
    ['seule réplique de la scène', ['START'], []],
    ['une réplique parmi d’autres', ['N1', 'START'], ['N1']],
  ])('%s : l’autosave relance le rejet et marque son coût', async (_name, ids, left) => {
    await openScene(ids)
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(outage())

    await act(() => state().rejectNode('START'))
    expect(state().syncStatus).toBe('error')
    expect(markNodeDeleted).not.toHaveBeenCalled()

    await wait(10_000)
    expect(sentIds()).toEqual([left, left])
    expect(state()).toMatchObject({ hasUnsavedChanges: false, syncStatus: 'synced' })
    expect(markNodeDeleted).toHaveBeenCalledExactlyOnceWith('START', SCENE)
  })

  it('scène quittée avant la relance : la scène vidée part, le coût est marqué', async () => {
    const { unmount } = await openScene(['START'])
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(outage())
    await act(() => state().rejectNode('START'))

    unmount()
    await wait(0)
    expect(sentIds()).toEqual([[], []])
    expect(markNodeDeleted).toHaveBeenCalledExactlyOnceWith('START', SCENE)
  })

  it('rejet annulé par CTRL+Z avant la relance : la réplique reste au serveur et son coût actif', async () => {
    await openScene(['N1', 'START'])
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(outage())
    await act(() => state().rejectNode('START'))
    act(() => state().undo())

    await wait(10_000)
    expect(sentIds().at(-1)).toEqual(['N1', 'START'])
    expect(state().hasUnsavedChanges).toBe(false)
    expect(markNodeDeleted).not.toHaveBeenCalled()
  })

  it('rejet enregistré puis annulé : le coût redevient actif ; CTRL+Y le marque de nouveau', async () => {
    await openScene(['N1', 'START'])
    await act(() => state().rejectNode('START'))
    expect(markNodeDeleted).toHaveBeenCalledOnce()

    act(() => state().undo())
    await wait(100)
    expect(restoreNodeCalls).toHaveBeenCalledExactlyOnceWith('START', SCENE, ['call-1'])

    act(() => state().redo())
    await wait(100)
    expect(markNodeDeleted).toHaveBeenCalledTimes(2)
    expect(restoreNodeCalls).toHaveBeenCalledOnce()
  })

  it('ouverture rejetée puis écrite autrement sous le même identifiant : l’ancien coût reste marqué', async () => {
    await openScene(['START'])
    await act(() => state().rejectNode('START'))
    act(() =>
      state().addNode({ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { ...pending('START'), line: 'Autre ouverture' } }),
    )
    await wait(100)
    expect(sentIds().at(-1)).toEqual(['START'])
    expect(restoreNodeCalls).not.toHaveBeenCalled()
  })

  it('dernière réplique supprimée à la main : la scène vidée s’enregistre, sans coût marqué', async () => {
    await openScene(['START'])
    act(() => state().deleteNode('START'))

    await wait(100)
    expect(sentIds()).toEqual([[]])
    expect(markNodeDeleted).not.toHaveBeenCalled()
  })
})
