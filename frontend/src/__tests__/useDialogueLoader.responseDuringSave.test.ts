/**
 * Une réponse arrivée pendant l'enregistrement qui précède un changement de dialogue
 * est enregistrée dans son dialogue avant que le suivant ne le remplace.
 * Les stores sont les vrais ; seules les API sont simulées.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { useDialogueLoader } from '../hooks/useDialogueLoader'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'
import * as graphAPI from '../api/graph'
import * as documentsAPI from '../api/documents'

vi.mock('../api/unityDialogues', () => ({ getUnityDialogue: vi.fn() }))
vi.mock('../api/documents', () => ({
  getDocument: vi.fn(),
  getLayout: vi.fn(),
  putDocument: vi.fn(),
  putLayout: vi.fn(),
}))
vi.mock('../api/graph', () => ({
  generateNode: vi.fn(),
  validateGraph: vi.fn(),
  detectContextDropping: vi.fn(),
}))
vi.mock('../utils/graphJournal', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/graphJournal')>()),
  writeJournalEntry: vi.fn().mockResolvedValue(undefined),
  acknowledgeJournal: vi.fn().mockResolvedValue(undefined),
  readJournalEntry: vi.fn().mockResolvedValue(null),
  discardJournal: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('../components/shared/Toast', () => ({ toastManager: { show: vi.fn() } }))

function documentOf(name: string) {
  return {
    schemaVersion: '1.1.0',
    nodes: [
      {
        id: 'START',
        speaker: 'PNJ',
        line: `${name} : ouverture`,
        choices: [{ choiceId: 'c1', text: 'Continuer' }],
      },
    ],
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const routeTo = (id: string) => ({ normalizedDialogueId: id, decodedDialogueId: id })
const ROUTE_A = routeTo('a')
const ROUTE_B = routeTo('b')

const generated = {
  node: { id: 'SUITE', speaker: 'PNJ', line: 'Suite payée pour le dialogue A' },
  suggested_connections: [],
  parent_node_id: 'START',
}

type PutDocument = Awaited<ReturnType<typeof documentsAPI.putDocument>>

/** Ids des nœuds du dernier document envoyé pour ce dialogue. */
function lastSentNodeIds(documentId: string): string[] {
  const calls = vi.mocked(documentsAPI.putDocument).mock.calls.filter((c) => c[0] === documentId)
  const body = calls.at(-1)?.[1] as { document: { nodes: Array<{ id: string }> } } | undefined
  return body?.document.nodes.map((n) => n.id) ?? []
}

describe('useDialogueLoader — réponse arrivée pendant l’enregistrement avant changement', () => {
  const toast = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    useGraphStore.getState().resetGraph()
    vi.mocked(documentsAPI.getDocument).mockImplementation(async (id: string) => {
      if (id !== 'a' && id !== 'b') throw { response: { status: 404 } }
      return { document: documentOf(id), revision: 1 } as never
    })
    vi.mocked(documentsAPI.getLayout).mockResolvedValue({ layout: {}, revision: 1 } as never)
    vi.mocked(documentsAPI.putDocument).mockResolvedValue({ revision: 2 } as PutDocument)
    vi.mocked(documentsAPI.putLayout).mockResolvedValue({ revision: 2 } as never)
    vi.mocked(graphAPI.validateGraph).mockResolvedValue({ errors: [], warnings: [], valid: true })
  })

  /** Génération en vol dans A, saisie en attente, puis passage à B avec le PUT retenu. */
  async function switchWhileSaving() {
    const hook = renderHook(({ target }) => useDialogueLoader(toast, target), {
      initialProps: { target: ROUTE_A },
    })
    await waitFor(() => expect(hook.result.current.isLoadingDialogue).toBe(false))
    await waitFor(() => expect(useGraphStore.getState().documentId).toBe('a'))

    const call = deferred<typeof generated>()
    vi.mocked(graphAPI.generateNode).mockReturnValue(call.promise)
    let generation!: Promise<unknown>
    act(() => {
      generation = useGraphStore.getState().generateFromNode('START', '', {})
    })
    await waitFor(() => expect(graphAPI.generateNode).toHaveBeenCalled())

    const firstPut = deferred<PutDocument>()
    vi.mocked(documentsAPI.putDocument).mockReturnValueOnce(firstPut.promise)
    act(() => {
      useGraphStore.getState().markDirty()
      hook.rerender({ target: ROUTE_B })
    })
    await waitFor(() => expect(documentsAPI.putDocument).toHaveBeenCalledTimes(1))
    return { hook, call, generation, firstPut }
  }

  it('la réponse est enregistrée dans son dialogue avant le chargement du suivant', async () => {
    const { call, generation, firstPut } = await switchWhileSaving()

    await act(async () => {
      call.resolve(generated)
      await generation
      firstPut.resolve({ revision: 2 } as PutDocument)
    })
    await waitFor(() => expect(useGraphStore.getState().documentId).toBe('b'))

    expect(lastSentNodeIds('a')).toContain('SUITE')
    expect(lastSentNodeIds('b')).toEqual([])
  })

  it('si ce second enregistrement échoue, le graphe reste ouvert avec la réponse', async () => {
    const { hook, call, generation, firstPut } = await switchWhileSaving()
    vi.mocked(documentsAPI.putDocument).mockRejectedValue(
      Object.assign(new Error('refusé'), { response: { status: 422 } }),
    )

    await act(async () => {
      call.resolve(generated)
      await generation
      firstPut.resolve({ revision: 2 } as PutDocument)
    })
    await waitFor(() => expect(useGraphViewStore.getState().routeDialogueRevert).toBe('a'))
    expect(hook.result.current.isLoadingDialogue).toBe(false)

    expect(useGraphStore.getState().documentId).toBe('a')
    expect(useGraphStore.getState().nodes.map((n) => n.id)).toContain('SUITE')
    expect(useGraphStore.getState().hasUnsavedChanges).toBe(true)
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('Impossible de sauvegarder'), 'error')
  })
})
