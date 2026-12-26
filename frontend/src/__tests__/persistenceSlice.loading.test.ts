/** Ouvrir une scène : ce que rend sa lecture, depuis le serveur ou son fichier, et ce qu'une lecture dépassée laisse. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as documentsAPI from '../api/documents'
import { useAuthStore } from '../store/authStore'
import { useGraphStore } from '../store/graphStore'

vi.mock('../api/documents', () => ({
  getDocument: vi.fn(),
  getLayout: vi.fn(),
  putDocument: vi.fn(),
  putLayout: vi.fn(),
  putDocumentKeepalive: vi.fn(),
  putLayoutKeepalive: vi.fn(),
}))

const DOC_ID = 'scene-a'
const NODES = [
  { id: 'START', speaker: 'Korga', line: 'Entre.', nextNode: 'node-a' },
  { id: 'node-a', speaker: 'Korga', line: 'Assieds-toi.' },
]
const LAYOUT = { nodes: {}, nodesLR: { START: { x: 0, y: 0 }, 'node-a': { x: 700, y: 60 } } }
const state = () => useGraphStore.getState()
const positions = () => state().nodes.map(({ position }) => position)

/** Le prochain appel attend sa réponse. */
function hold(call: (...args: never[]) => Promise<unknown>) {
  let answer!: (value: never) => void
  let refuse!: (error: unknown) => void
  vi.mocked(call).mockReturnValueOnce(new Promise((resolve, reject) => ([answer, refuse] = [resolve, reject])) as never)
  return { answer: (value: unknown) => answer(value as never), refuse }
}

beforeEach(() => {
  vi.clearAllMocks()
  state().resetGraph()
  vi.mocked(documentsAPI.getDocument).mockResolvedValue({
    document: { schemaVersion: '1.2.0', nodes: NODES },
    schemaVersion: '1.2.0',
    revision: 3,
  })
  vi.mocked(documentsAPI.getLayout).mockResolvedValue({ layout: LAYOUT, revision: 2 })
  vi.mocked(documentsAPI.putLayout).mockResolvedValue({ revision: 3 })
})

describe('depuis son fichier', () => {
  it('une simple liste de répliques devient un document, avec la disposition du serveur', async () => {
    await state().loadDialogueFromRawJson(JSON.stringify(NODES), DOC_ID)
    expect(state().document).toMatchObject({ schemaVersion: expect.any(String), nodes: NODES })
    expect(positions()).toEqual([LAYOUT.nodesLR.START, LAYOUT.nodesLR['node-a']])
    expect(state()).toMatchObject({
      documentId: DOC_ID,
      documentRevision: 1,
      layoutRevision: 1,
      documentPersisted: false,
      acknowledgedLayout: null,
      acknowledgedScene: { document: state().document, scene: state().scene, layout: { nodesLR: LAYOUT.nodesLR } },
      dialogueMetadata: { node_count: 2, edge_count: 1, filename: DOC_ID },
      isLoading: false,
    })
  })

  it('disposition illisible : la scène s’ouvre quand même', async () => {
    vi.mocked(documentsAPI.getLayout).mockRejectedValue(new Error('panne'))
    await state().loadDialogueFromRawJson(JSON.stringify({ nodes: NODES }), DOC_ID)
    expect(state().nodes).toHaveLength(2)
  })

  it.each(['{', 'null'])('contenu illisible (%s) : l’échec se dit et le chargement s’arrête', async (content) => {
    await expect(state().loadDialogueFromRawJson(content, DOC_ID)).rejects.toThrow(
      content === '{' ? 'Contenu JSON invalide' : Error,
    )
    expect(state().isLoading).toBe(false)
  })
})

describe('depuis le serveur', () => {
  it('droits et état acquitté sont ceux qu’il rend', async () => {
    const { document, ...served } = await documentsAPI.getDocument(DOC_ID)
    vi.mocked(documentsAPI.getDocument).mockResolvedValue({
      ...served,
      document,
      capabilities: { can_read: true, can_edit: false, can_delete: true, is_owner: true },
    })
    await state().loadDialogueByDocumentId(DOC_ID)
    expect(state()).toMatchObject({
      canEditDocument: false,
      canDeleteDocument: true,
      isDocumentOwner: true,
      documentPersisted: true,
      documentRevision: 3,
      layoutRevision: 2,
      acknowledgedLayout: { nodesLR: LAYOUT.nodesLR },
      dialogueMetadata: { node_count: 2, edge_count: 1, filename: DOC_ID },
    })
  })

  it('première disposition envoyée puis autre scène ouverte : sa révision n’est pas pour elle', async () => {
    useAuthStore.setState({ user: { id: 'ana', username: 'ana', role: 'writer', is_active: true } })
    vi.mocked(documentsAPI.getLayout).mockResolvedValueOnce({ layout: {}, revision: 1 })
    const first = hold(documentsAPI.putLayout)
    await state().loadDialogueByDocumentId(DOC_ID)
    expect(documentsAPI.putLayout).toHaveBeenCalledTimes(1)
    state().incrementLoadSeq()
    await state().loadDialogueByDocumentId('scene-b')
    first.answer({ revision: 40 })
    await new Promise((done) => setTimeout(done))
    expect(state()).toMatchObject({ documentId: 'scene-b', layoutRevision: 2, loadedByUserId: 'ana' })
  })

  it('en échec : l’erreur remonte et le chargement s’arrête', async () => {
    vi.mocked(documentsAPI.getDocument).mockRejectedValue(new Error('panne'))
    await expect(state().loadDialogueByDocumentId(DOC_ID)).rejects.toThrow('panne')
    expect(state().isLoading).toBe(false)
  })
})

describe('autre scène demandée entre-temps', () => {
  it.each([
    ['réussie', { document: { nodes: [NODES[1]] }, revision: 9 }, null],
    ['en échec', null, new Error('panne')],
  ])('lecture %s de la première : elle se tait, la seconde reste ouverte', async (_name, served, error) => {
    const first = hold(documentsAPI.getDocument)
    const loading = state().loadDialogueByDocumentId(DOC_ID)
    state().incrementLoadSeq()
    useGraphStore.setState({ isLoading: true })
    if (error) first.refuse(error)
    else first.answer(served)
    await loading
    expect(state().isLoading).toBe(true)
    await state().loadDialogueByDocumentId('scene-b')
    expect(state()).toMatchObject({ documentId: 'scene-b', documentRevision: 3, isLoading: false })
  })

  it('un enregistrement en cours ne s’affiche plus : il est de la scène quittée', () => {
    useGraphStore.setState({ isSaving: true })
    const before = state().activeSaveSeq
    state().incrementLoadSeq()
    expect(state().isSaving).toBe(false)
    expect(state().activeSaveSeq).toBeGreaterThan(before)
  })
})
