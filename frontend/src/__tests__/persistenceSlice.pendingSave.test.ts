/**
 * Un enregistrement en vol : ce que la barre d'état en montre, ce que l'auteur écrit pendant ce temps
 * et les envois encore sans réponse, d'où une fusion sait reconnaître les nôtres.
 */
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as documentsAPI from '../api/documents'
import { useAuthStore } from '../store/authStore'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'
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
const HOME = { START: { x: 0, y: 0 }, 'node-a': { x: 520, y: 0 } }
const documentOf = (line: string) => ({
  schemaVersion: '1.2.0',
  title: 'Atelier',
  nodes: [
    { id: 'START', speaker: 'Korga', line: 'Entre.', nextNode: 'node-a' },
    { id: 'node-a', speaker: 'Korga', line },
  ],
})

const state = () => useGraphStore.getState()
const type = (line: string) => state().updateNode('START', { data: { ...state().nodes[0].data, line } })
const refusal = (status: number, data: Record<string, unknown> = {}) =>
  Object.assign(new Error('refusé'), { response: { status, data } })
const puts = () => vi.mocked(documentsAPI.putDocument).mock.calls.map(([, body]) => body)
const unanswered = () => state().unansweredSaves.map(({ saveId }) => saveId)

/** Le prochain envoi attend sa réponse. */
function holdPut(
  put: typeof documentsAPI.putDocument | typeof documentsAPI.putDocumentKeepalive | typeof documentsAPI.putLayout,
) {
  let answer!: (value: { revision: number }) => void
  let refuse!: (error: unknown) => void
  vi.mocked(put).mockReturnValueOnce(new Promise((resolve, reject) => ([answer, refuse] = [resolve, reject])))
  return { answer, refuse }
}

beforeEach(async () => {
  await journal.resetGraphJournalForTests()
  vi.stubGlobal('indexedDB', new IDBFactory())
  vi.clearAllMocks()
  state().resetGraph()
  useGraphStore.setState({ pendingVersionOrigins: {} })
  useAuthStore.setState({ user: { id: 'ana', username: 'ana', role: 'writer', is_active: true } })
  vi.mocked(documentsAPI.getDocument).mockResolvedValue({
    document: documentOf('Assieds-toi.'),
    schemaVersion: '1.2.0',
    revision: 3,
  })
  vi.mocked(documentsAPI.getLayout).mockResolvedValue({ layout: { nodes: {}, nodesLR: HOME }, revision: 1 })
  vi.mocked(documentsAPI.putDocument).mockReset().mockResolvedValue({ revision: 4 })
  vi.mocked(documentsAPI.putLayout).mockReset().mockResolvedValue({ revision: 2 })
  vi.mocked(documentsAPI.putDocumentKeepalive).mockReset().mockResolvedValue(null)
  vi.mocked(documentsAPI.putLayoutKeepalive).mockReset().mockResolvedValue(null)
  state().incrementLoadSeq()
  await state().loadDialogueByDocumentId(DOC_ID)
})

afterEach(() => vi.unstubAllGlobals())

describe('ce que l’écran montre', () => {
  it('l’erreur et les champs en faute d’avant partent dès l’envoi', async () => {
    useGraphStore.setState({
      lastSaveError: 'Panne',
      documentFieldErrors: [{ nodeId: 'START', field: 'line', message: 'Vide' }],
    })
    const { answer } = holdPut(documentsAPI.putDocument)
    const saved = state().saveDialogue()
    expect(state()).toMatchObject({ isSaving: true, lastSaveError: null, documentFieldErrors: [] })
    answer({ revision: 4 })
    await saved
  })

  it('champ refusé : la réplique est montrée et le champ marqué, sans message global', async () => {
    const issue = { message: 'Réplique vide', path: 'nodes.1.line', node_id: 'node-a' }
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(
      refusal(422, { error: { details: { structured_errors: [issue] } } }),
    )
    useGraphViewStore.getState().clearFocus()
    await expect(state().saveDialogue()).rejects.toThrow()
    expect(state()).toMatchObject({
      documentFieldErrors: [{ nodeId: 'node-a', field: 'line', message: 'Réplique vide' }],
      selectedNodeId: 'node-a',
      lastSaveError: null,
      isSaving: false,
      syncStatus: 'error',
    })
    expect(useGraphViewStore.getState().focusQueue).toEqual(['node-a'])
  })

  it('refus sans champ à montrer : sa raison, pas l’enveloppe', async () => {
    const error = { message: 'Validation échouée', details: { structured_errors: [{ message: 'Scène trop longue' }] } }
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(refusal(422, { error }))
    await expect(state().saveDialogue()).rejects.toThrow()
    expect(state()).toMatchObject({ documentFieldErrors: [], lastSaveError: 'Scène trop longue' })
  })

  it('sans scène ouverte : refus dit à l’écran, rien n’est envoyé', async () => {
    state().resetGraph()
    await expect(state().saveDialogue()).rejects.toThrow('Aucun document canonique chargé')
    expect(state()).toMatchObject({
      isSaving: false,
      lastSaveError: 'Aucun document canonique chargé',
      syncStatus: 'error',
    })
    expect(documentsAPI.putDocument).not.toHaveBeenCalled()
  })
})

describe('écrit pendant l’envoi', () => {
  it('titre effacé : il ne revient pas avec la réponse, et reste à enregistrer', async () => {
    state().setDocumentTitle('Forge')
    const { answer } = holdPut(documentsAPI.putDocument)
    const saved = state().saveDialogue()
    state().setDocumentTitle(null)
    answer({ revision: 4 })
    await saved
    expect(state().document).not.toHaveProperty('title')
    expect(state()).toMatchObject({ titleDirty: true, hasUnsavedChanges: true })
  })

  it('flag changé : il reste à enregistrer, l’envoi en vol portait l’ancien', async () => {
    const flag = (value: boolean) => [{ flagId: 'porte', flagName: 'porte', value }]
    state().setDialogueFlagBindings(flag(true) as never)
    const { answer } = holdPut(documentsAPI.putDocument)
    const saved = state().saveDialogue()
    state().setDialogueFlagBindings(flag(false) as never)
    answer({ revision: 4 })
    await saved
    expect(state()).toMatchObject({ flagsDirty: true, hasUnsavedChanges: true })
    await state().saveDialogue()
    expect(state()).toMatchObject({ flagsDirty: false, hasUnsavedChanges: false })
  })

  it('autre état du serveur à garder, demandé pendant l’envoi : sa marque attend le suivant', async () => {
    useGraphStore.setState({ pendingVersionOrigins: { [DOC_ID]: { origin: 'lot' } } })
    const { answer } = holdPut(documentsAPI.putDocument)
    const saved = state().saveDialogue()
    useGraphStore.setState({ pendingVersionOrigins: { [DOC_ID]: { origin: 'merge' } } })
    answer({ revision: 4 })
    await saved
    expect(state().pendingVersionOrigins).toEqual({ [DOC_ID]: { origin: 'merge' } })
  })

  it('disposition remplacée pendant l’envoi : celle qui est partie ne la recouvre pas', async () => {
    const { answer } = holdPut(documentsAPI.putDocument)
    const saved = state().saveDialogue()
    const replaced = { nodes: {}, nodesLR: { START: { x: 40, y: 40 }, 'node-a': { x: 600, y: 40 } } }
    useGraphStore.setState({ layout: replaced })
    answer({ revision: 4 })
    await saved
    expect(state().layout).toBe(replaced)
  })

  it('après la réponse, le document tenu est celui qui est parti', async () => {
    type('Entre donc.')
    await state().saveDialogue()
    expect(state().document).toEqual(puts()[0].document)
  })
})

describe('réponse de la disposition arrivée trop tard', () => {
  /** Document accepté, disposition en vol. */
  async function saveUntilLayout() {
    state().updateNodePosition('node-a', { x: 900, y: 80 })
    const { answer } = holdPut(documentsAPI.putLayout)
    const saved = state().saveDialogue()
    await vi.waitFor(() => expect(documentsAPI.putLayout).toHaveBeenCalledTimes(1))
    return { answer, saved }
  }

  it('autre scène ouverte entre-temps : elle garde son document et sa révision, et ce qui y est tapé reste à enregistrer', async () => {
    const { answer, saved } = await saveUntilLayout()
    vi.mocked(documentsAPI.getDocument).mockResolvedValue({
      document: { ...documentOf('Dehors.'), title: 'Cour' },
      schemaVersion: '1.2.0',
      revision: 30,
    })
    state().incrementLoadSeq()
    await state().loadDialogueByDocumentId('scene-b')
    type('Ouvre.')
    const { document } = state()
    answer({ revision: 2 })
    await saved
    expect(document).toMatchObject({ title: 'Cour' })
    expect(state().document).toBe(document)
    expect(state()).toMatchObject({ documentId: 'scene-b', documentRevision: 30, hasUnsavedChanges: true })
  })

  it('page quittée entre-temps : la scène reste en cours d’enregistrement jusqu’à la réponse du dernier envoi', async () => {
    const { answer, saved } = await saveUntilLayout()
    const last = holdPut(documentsAPI.putDocumentKeepalive)
    const left = state().saveDialogue({ keepalive: true })
    answer({ revision: 2 })
    await saved
    const { isSaving } = state()
    // Répondu avant toute vérification : un envoi laissé en vol bloquerait la file des tests suivants.
    last.answer({ revision: 5 })
    await left
    expect(isSaving).toBe(true)
    expect(state()).toMatchObject({ isSaving: false, documentRevision: 5 })
  })
})

describe('disposition en échec après l’accord du document', () => {
  it('le document est acquis : sa copie et sa révision sont tenues, l’enregistrement reste en erreur', async () => {
    type('Entre donc.')
    state().updateNodePosition('node-a', { x: 900, y: 80 })
    vi.mocked(documentsAPI.putLayout).mockRejectedValueOnce(refusal(500))
    await expect(state().saveDialogue()).rejects.toThrow()
    expect(state().document).toEqual(puts()[0].document)
    expect(state()).toMatchObject({ documentRevision: 4, hasUnsavedChanges: true, syncStatus: 'error' })
  })
})

describe('scène ouverte depuis son fichier, jamais enregistrée', () => {
  it('une fois créée au serveur, elle ne se recrée plus : supprimée ailleurs, l’envoi est refusé', async () => {
    state().incrementLoadSeq()
    await state().loadDialogueFromRawJson(JSON.stringify(documentOf('Assieds-toi.')), DOC_ID)
    await state().saveDialogue()
    await state().saveDialogue()
    expect(puts().map(({ mustExist }) => mustExist)).toEqual([undefined, true])
  })
})

describe('envois sans réponse', () => {
  it('sans réponse ou en panne, un envoi a pu arriver : il est retenu ; un refus net, non', async () => {
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(new Error('réseau')).mockRejectedValueOnce(refusal(422))
    await expect(state().saveDialogue()).rejects.toThrow()
    await expect(state().saveDialogue()).rejects.toThrow()
    expect(unanswered()).toEqual([puts()[0].saveId])
  })

  it('une réponse solde les envois d’avant, pas celui parti depuis', async () => {
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(new Error('réseau'))
    await expect(state().saveDialogue()).rejects.toThrow()
    const first = holdPut(documentsAPI.putDocument)
    const last = holdPut(documentsAPI.putDocumentKeepalive)
    const saved = state().saveDialogue()
    const left = state().saveDialogue({ keepalive: true })
    const leaving = vi.mocked(documentsAPI.putDocumentKeepalive).mock.calls[0][1].saveId
    first.answer({ revision: 4 })
    await saved
    expect(unanswered()).toEqual([leaving])
    last.answer({ revision: 5 })
    await left
    expect(unanswered()).toEqual([])
  })

  it('une longue panne n’en garde que les cinquante derniers', async () => {
    vi.mocked(documentsAPI.putDocument).mockRejectedValue(new Error('réseau'))
    for (let sent = 0; sent < 52; sent += 1) await expect(state().saveDialogue()).rejects.toThrow()
    expect(unanswered()).toEqual(puts().slice(2).map(({ saveId }) => saveId))
  })
})

describe('page quittée pendant un envoi', () => {
  const leaving = () => vi.mocked(documentsAPI.putDocumentKeepalive).mock.calls.map(([, body]) => body)

  it('deux départs de suite : le second part de la révision que le premier va produire, même le premier envoi revenu', async () => {
    const first = holdPut(documentsAPI.putDocument)
    const second = holdPut(documentsAPI.putDocumentKeepalive)
    vi.mocked(documentsAPI.putDocumentKeepalive).mockResolvedValue({ revision: 6 })
    const saved = state().saveDialogue()
    const left = state().saveDialogue({ keepalive: true })
    first.answer({ revision: 4 })
    await saved
    const leftAgain = state().saveDialogue({ keepalive: true })
    expect(leaving().map(({ revision }) => revision)).toEqual([4, 5])
    expect(leaving()[1].afterSaveId).toBe(leaving()[0].saveId)
    second.answer({ revision: 5 })
    await Promise.all([left, leftAgain])
  })

  it('page gardée finalement : l’enregistrement suivant attend tous ceux en vol', async () => {
    const first = holdPut(documentsAPI.putDocument)
    vi.mocked(documentsAPI.putDocumentKeepalive).mockResolvedValue({ revision: 5 })
    const saved = state().saveDialogue()
    await state().saveDialogue({ keepalive: true })
    const next = state().saveDialogue()
    await new Promise((done) => setTimeout(done, 20))
    expect(documentsAPI.putDocument).toHaveBeenCalledTimes(1)
    first.answer({ revision: 4 })
    await Promise.all([saved, next])
    expect(puts().map(({ revision }) => revision)).toEqual([3, 5])
  })

  it('disposition d’une autre scène envoyée avant : elle ne sert pas à deviner la révision de celle-ci', async () => {
    state().updateNodePosition('node-a', { x: 900, y: 80 })
    await state().saveDialogue()
    vi.mocked(documentsAPI.getLayout).mockResolvedValue({ layout: { nodes: {}, nodesLR: HOME }, revision: 7 })
    state().incrementLoadSeq()
    await state().loadDialogueByDocumentId('scene-b')
    const { answer } = holdPut(documentsAPI.putDocument)
    const saved = state().saveDialogue()
    state().updateNodePosition('node-a', { x: 900, y: 80 })
    await state().saveDialogue({ keepalive: true })
    expect(vi.mocked(documentsAPI.putLayoutKeepalive).mock.calls[0][1].revision).toBe(7)
    answer({ revision: 4 })
    await saved
  })
})

describe('conflits', () => {
  it('disposition réécrite sans fin ailleurs : l’envoi renonce au lieu de tourner', async () => {
    state().updateNodePosition('node-a', { x: 900, y: 80 })
    vi.mocked(documentsAPI.putLayout).mockImplementation(async (_id, { revision }) => {
      throw refusal(409, { layout: { nodes: {}, nodesLR: HOME }, revision: revision + 1 })
    })
    await expect(state().saveDialogue()).rejects.toThrow()
    expect(documentsAPI.putLayout).toHaveBeenCalledTimes(6)
    expect(state().syncStatus).toBe('error')
  })

  it('la fusion est recopiée au journal local avant de repartir', async () => {
    type('Entre donc.')
    // Demandée au moment du second envoi : la file du journal ne rend que ce qui y est entré avant lui,
    // jamais la copie que `graphJournalWriter` fait de la même saisie au bout de 150 ms.
    let journaled: ReturnType<typeof journal.readJournalEntry> | undefined
    vi.mocked(documentsAPI.putDocument)
      .mockRejectedValueOnce(refusal(409, { document: documentOf('Reste debout.'), revision: 9 }))
      .mockImplementationOnce(async () => {
        journaled = journal.readJournalEntry({ userId: 'ana', documentId: DOC_ID })
        return { revision: 10 }
      })
    await state().saveDialogue()
    expect(await journaled).toMatchObject({
      baseRevision: 9,
      document: { nodes: [{ line: 'Entre donc.' }, { line: 'Reste debout.' }] },
    })
  })

  it('page quittée, document et disposition partis ensemble : la fusion attend l’issue de la seconde, perdue, puis la renvoie', async () => {
    state().updateNodePosition('node-a', { x: 900, y: 80 })
    vi.mocked(documentsAPI.putDocumentKeepalive).mockRejectedValueOnce(
      refusal(409, { document: documentOf('Reste debout.'), revision: 9 }),
    )
    let loseLayout!: (error: unknown) => void
    vi.mocked(documentsAPI.putLayoutKeepalive).mockReturnValueOnce(new Promise((_, reject) => (loseLayout = reject)))
    vi.mocked(documentsAPI.getLayout).mockClear()
    vi.mocked(documentsAPI.getLayout).mockResolvedValue({
      layout: { nodes: {}, nodesLR: { ...HOME, START: { x: 0, y: 300 } } },
      revision: 6,
    })
    const saved = state().saveDialogue({ keepalive: true })
    await new Promise((done) => setTimeout(done, 20))
    expect(documentsAPI.getLayout).not.toHaveBeenCalled()

    loseLayout(new Error('réseau'))
    await saved
    expect(vi.mocked(documentsAPI.putLayoutKeepalive).mock.calls[1][1]).toMatchObject({
      revision: 6,
      layout: { nodesLR: { START: { x: 0, y: 300 }, 'node-a': { x: 900, y: 80 } } },
    })
  })

  it('disposition d’ouverture encore en vol pendant la relecture : on ne sait plus ce que le serveur tient, elle repart', async () => {
    vi.mocked(documentsAPI.getLayout).mockResolvedValue({ layout: {}, revision: 1 })
    vi.mocked(documentsAPI.putLayout).mockReturnValueOnce(new Promise(() => {}))
    state().incrementLoadSeq()
    await state().loadDialogueByDocumentId(DOC_ID)
    const opening = vi.mocked(documentsAPI.putLayout).mock.calls[0][1].layout
    vi.mocked(documentsAPI.getLayout).mockResolvedValue({ layout: opening, revision: 1 })
    type('Entre donc.')
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(
      refusal(409, { document: documentOf('Reste debout.'), revision: 9 }),
    )
    await state().saveDialogue()
    expect(vi.mocked(documentsAPI.putLayout).mock.calls.map(([, { layout }]) => layout)).toEqual([opening, opening])
  })
})

describe('session tombée en invité', () => {
  it('la saisie en attente ne part pas en invité ; reconnecté, son auteur l’enregistre', async () => {
    const author = useAuthStore.getState().user
    type('Écrit juste avant.')
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true } })
    await expect(state().saveDialogue()).resolves.toMatchObject({ success: false })
    await expect(state().saveDialogue({ keepalive: true })).resolves.toMatchObject({ success: false })
    expect(documentsAPI.putDocument).not.toHaveBeenCalled()
    expect(documentsAPI.putDocumentKeepalive).not.toHaveBeenCalled()
    expect(state().hasUnsavedChanges).toBe(true)
    expect(state().lastSaveError).toBeNull()

    useAuthStore.setState({ user: author })
    await state().saveDialogue()
    expect(puts()).toHaveLength(1)
    expect(state().hasUnsavedChanges).toBe(false)
  })
})
