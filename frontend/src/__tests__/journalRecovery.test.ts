/**
 * Story 20.28 : un enregistrement non acquitté survit au plantage de l'onglet et se propose à la
 * réouverture de la scène. Journal réel (fake-indexeddb) ; seul le serveur est simulé.
 */
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Node } from 'reactflow'
import voknir from '../../../tests/fixtures/unity_dialogues/inputs/voknir-atelier-cartographe.json'
import * as documentsAPI from '../api/documents'
import * as graphAPI from '../api/graph'
import { useAuthStore } from '../store/authStore'
import { useGraphStore } from '../store/graphStore'
import { pendingJournalEntry } from '../store/persistence/journalEntry'
import { announceServerVersion } from '../store/utils/announceServerVersion'
import { buildSavePayload } from '../utils/graphSavePayload'
import { toPersistedLayout } from '../utils/syncDocLayout'
import * as journal from '../utils/graphJournal'

vi.mock('../api/documents', () => ({
  getDocument: vi.fn(),
  getLayout: vi.fn(),
  putDocument: vi.fn(),
  putLayout: vi.fn(),
  putDocumentKeepalive: vi.fn(),
  putLayoutKeepalive: vi.fn(),
}))
vi.mock('../store/utils/announceServerVersion', { spy: true })
vi.mock('../api/graph', () => ({
  validateGraph: vi.fn(),
}))
vi.mock('../utils/graphJournal', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../utils/graphJournal')>()
  return { ...actual, writeJournalEntry: vi.fn(actual.writeJournalEntry) }
})

const ACCOUNT = { id: 'ana', username: 'ana', role: 'writer', is_active: true } as const
const INITIAL_AUTH = { ...useAuthStore.getState(), user: ACCOUNT }
const NETWORK_ERROR = () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' })
const DOC_ID = 'scene-a'
const JOURNAL_KEY = { userId: ACCOUNT.id, documentId: DOC_ID }
const SERVER_LINE = '« Entre. »'
const LOST_LINE = '« Entre, et ferme derrière toi. »'

const DOCUMENT = {
  schemaVersion: '1.2.0',
  title: 'Atelier',
  nodes: [
    { id: 'START', speaker: 'Korga', line: SERVER_LINE, nextNode: 'node-a' },
    { id: 'node-a', speaker: 'Korga', line: '« Assieds-toi. »' },
  ],
}
const LAYOUT = { nodes: {}, nodesLR: { START: { x: 0, y: 0 }, 'node-a': { x: 520, y: 0 } } }

const state = () => useGraphStore.getState()
const lineOf = (id: string) =>
  (state().nodes.find((n) => n.id === id) as Node).data.line as string

function serve(document: Record<string, unknown>, revision: number) {
  vi.mocked(documentsAPI.getDocument).mockResolvedValue({
    document,
    schemaVersion: '1.2.0',
    revision,
  })
}

async function open(id = DOC_ID) {
  state().incrementLoadSeq()
  await state().loadDialogueByDocumentId(id)
}

function editLine(id: string, line: string) {
  const node = state().nodes.find((n) => n.id === id) as Node
  state().updateNode(id, { data: { ...node.data, line } })
}

/** Saisie partie au PUT puis onglet perdu : le serveur n'a jamais rien reçu. */
async function crashWhileSaving() {
  serve(DOCUMENT, 3)
  await open()
  editLine('START', LOST_LINE)
  vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(NETWORK_ERROR())
  await expect(state().saveDialogue()).rejects.toThrow()
  expect(state().syncStatus).toBe('offline')
  state().resetGraph()
}

async function waitForJournalQueue() {
  // Toute opération passe par la même file : une lecture attend les précédentes.
  await journal.readJournalEntry({ ...JOURNAL_KEY, documentId: '__flush__' })
}

beforeEach(async () => {
  await journal.resetGraphJournalForTests()
  vi.stubGlobal('indexedDB', new IDBFactory())
  vi.clearAllMocks()
  state().resetGraph()
  useAuthStore.setState(INITIAL_AUTH, true)
  vi.mocked(documentsAPI.getLayout).mockResolvedValue({ layout: LAYOUT, revision: 1 })
  vi.mocked(documentsAPI.putDocument).mockResolvedValue({ revision: 4 })
  vi.mocked(documentsAPI.putLayout).mockResolvedValue({ revision: 2 })
  vi.mocked(graphAPI.validateGraph).mockResolvedValue({ errors: [], warnings: [] } as never)
})

afterEach(async () => {
  await journal.resetGraphJournalForTests()
  vi.unstubAllGlobals()
})

describe('réouverture après plantage', () => {
  it('propose la reprise sans rien changer avant le choix de l’auteur', async () => {
    await crashWhileSaving()
    serve(DOCUMENT, 3)
    await open()

    await vi.waitFor(() => expect(state().journalRecovery).not.toBeNull())
    expect(state().journalRecovery).toMatchObject({
      documentId: DOC_ID,
      conflict: false,
    })
    expect(lineOf('START')).toBe(SERVER_LINE)
    expect(state().hasUnsavedChanges).toBe(false)
  })

  it('Reprendre applique la saisie, CTRL+Z rend la version du serveur, l’autosave l’enregistre', async () => {
    await crashWhileSaving()
    serve(DOCUMENT, 3)
    await open()
    await vi.waitFor(() => expect(state().journalRecovery).not.toBeNull())

    state().resumeJournal()
    expect(lineOf('START')).toBe(LOST_LINE)
    expect(state().journalRecovery).toBeNull()
    expect(state().hasUnsavedChanges).toBe(true)

    state().undo()
    expect(lineOf('START')).toBe(SERVER_LINE)
    state().redo()
    expect(lineOf('START')).toBe(LOST_LINE)

    await state().saveDialogue()
    const body = vi.mocked(documentsAPI.putDocument).mock.calls.at(-1)?.[1]
    expect(body?.revision).toBe(3)
    expect((body?.document.nodes as Array<{ line: string }>)[0].line).toBe(LOST_LINE)
    expect(state().syncStatus).toBe('synced')
    expect(state().hasUnsavedChanges).toBe(false)
    await waitForJournalQueue()
    expect(await journal.readJournalEntry(JOURNAL_KEY)).toBeNull()
  })

  it('Écarter efface le journal et ne touche à rien', async () => {
    await crashWhileSaving()
    serve(DOCUMENT, 3)
    await open()
    await vi.waitFor(() => expect(state().journalRecovery).not.toBeNull())

    state().discardJournalRecovery()
    expect(state().journalRecovery).toBeNull()
    expect(lineOf('START')).toBe(SERVER_LINE)
    expect(state().hasUnsavedChanges).toBe(false)
    expect(state().undoStack).toHaveLength(0)
    await waitForJournalQueue()
    expect(await journal.readJournalEntry(JOURNAL_KEY)).toBeNull()
  })

  it('conflit : Reprendre réunit la saisie perdue et la version du serveur, gardée comme version', async () => {
    await crashWhileSaving()
    const elsewhere = {
      ...DOCUMENT,
      nodes: [
        { ...DOCUMENT.nodes[0], line: '« Ailleurs. »' },
        { ...DOCUMENT.nodes[1], line: '« Reste debout. »' },
      ],
    }
    serve(elsewhere, 5)
    await open()
    await vi.waitFor(() => expect(state().journalRecovery).not.toBeNull())
    expect(state().journalRecovery).toMatchObject({ conflict: true })

    state().resumeJournal()
    await state().saveDialogue()
    const body = vi.mocked(documentsAPI.putDocument).mock.calls.at(-1)?.[1]
    expect(body?.revision).toBe(5)
    expect((body?.document.nodes as Array<{ line: string }>).map(({ line }) => line)).toEqual([
      LOST_LINE,
      '« Reste debout. »',
    ])
    expect(body?.versionOrigin).toBe('conflict')
    expect(announceServerVersion).toHaveBeenLastCalledWith(
      { origin: 'conflict', merge: expect.objectContaining({ collided: ['START'] }) },
      expect.anything(),
    )
  })

  it('scène récupérée d’une sauvegarde depuis : Reprendre rend la scène perdue entière', async () => {
    await crashWhileSaving()
    // La sauvegarde date d'avant la seconde réplique et portait un autre titre.
    vi.mocked(documentsAPI.getDocument).mockResolvedValue({
      document: { ...DOCUMENT, title: 'Ancien titre', nodes: [{ ...DOCUMENT.nodes[0], line: '« Ancienne. »' }] },
      schemaVersion: '1.2.0',
      revision: 9_000,
      recoveredRevision: 9_000,
    })
    await open()
    await vi.waitFor(() => expect(state().journalRecovery).not.toBeNull())
    expect(state().journalRecovery).toMatchObject({ recovered: { from: 3, isWorkedOn: false } })

    state().resumeJournal()
    await state().saveDialogue()

    const body = vi.mocked(documentsAPI.putDocument).mock.calls.at(-1)?.[1]
    expect(body).toMatchObject({
      revision: 9_000,
      versionOrigin: 'recovery',
      recoveredFromRevision: 3,
      document: { title: DOCUMENT.title },
    })
    expect((body?.document.nodes as Array<{ line: string }>).map(({ line }) => line)).toEqual([
      LOST_LINE,
      DOCUMENT.nodes[1].line,
    ])
  })

  it('le serveur tient un envoi de cette saisie, arrivé sans réponse : ni conflit, ni autre version', async () => {
    serve(DOCUMENT, 3)
    await open()
    editLine('START', LOST_LINE)
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(NETWORK_ERROR())
    await expect(state().saveDialogue()).rejects.toThrow()
    const sent = vi.mocked(documentsAPI.putDocument).mock.calls[0][1]
    // La frappe continue, copiée par l'écrivain du journal, puis l'onglet plante.
    editLine('START', 'Et la suite.')
    window.dispatchEvent(new Event('pagehide'))
    await waitForJournalQueue()
    state().resetGraph()

    vi.mocked(documentsAPI.getDocument).mockResolvedValue({
      document: sent.document,
      schemaVersion: '1.2.0',
      revision: 4,
      saveId: sent.saveId,
    })
    await open()
    await vi.waitFor(() => expect(state().journalRecovery).not.toBeNull())
    expect(state().journalRecovery).toMatchObject({ conflict: false })
    state().resumeJournal()
    expect(lineOf('START')).toBe('Et la suite.')
    expect(state().pendingVersionOrigins).toEqual({})
  })

  it('entrée d’avant la fusion, en conflit : tout est réuni, ce qu’elle ne modifiait pas reste au serveur', async () => {
    const [lostScene, serverScene] = [await serverSceneSheet('Brief d’avant.'), await serverSceneSheet('Brief du serveur.')]
    serve({ ...DOCUMENT, scene: lostScene, dialogueFlags: FLAGS }, 3)
    await open()
    editLine('START', LOST_LINE)
    const payload = buildSavePayload(state())
    await journal.writeJournalEntry({
      ...JOURNAL_KEY,
      seq: 99,
      baseRevision: 3,
      savedAt: Date.now(),
      document: payload.document,
      scene: payload.scene,
      layout: toPersistedLayout(payload.layout),
      flagBindings: payload.flagBindings,
      dirty: { scene: false, title: false, flags: false },
    })
    state().resetGraph()
    serve(
      {
        ...DOCUMENT,
        title: 'Titre serveur',
        scene: serverScene,
        dialogueFlags: SERVER_FLAGS,
        nodes: [...DOCUMENT.nodes, { id: 'node-b', speaker: 'Korga', line: 'Neuve.' }],
      },
      5,
    )
    await open()
    await vi.waitFor(() => expect(state().journalRecovery).toMatchObject({ conflict: true, base: null }))

    state().resumeJournal()
    expect(lineOf('START')).toBe(LOST_LINE)
    expect(lineOf('node-b')).toBe('Neuve.')
    expect(state().document?.title).toBe('Titre serveur')
    expect(state().scene).toEqual(serverScene)
    expect(state().dialogueFlagBindings).toEqual(SERVER_FLAGS)
  })

  it('poste partagé : un autre compte n’est jamais invité à reprendre cette saisie', async () => {
    await crashWhileSaving()
    useAuthStore.setState({ user: { ...ACCOUNT, id: 'marc', username: 'marc' } })
    serve(DOCUMENT, 3)
    await open()
    await waitForJournalQueue()
    expect(state().journalRecovery).toBeNull()

    useAuthStore.setState({ user: ACCOUNT })
    await open()
    await vi.waitFor(() => expect(state().journalRecovery).not.toBeNull())
  })

  it('autre compte connecté sur la scène restée ouverte : il ne reprend rien, sa saisie a son entrée', async () => {
    await crashWhileSaving()
    serve(DOCUMENT, 3)
    await open()
    await vi.waitFor(() => expect(state().journalRecovery).not.toBeNull())
    useAuthStore.setState({ user: { ...ACCOUNT, id: 'marc', username: 'marc' } })

    state().resumeJournal()
    expect(lineOf('START')).not.toBe(LOST_LINE)
    editLine('START', 'De Marc.')
    expect(pendingJournalEntry(state())).toMatchObject({ userId: 'marc' })
    await state().saveDialogue()
    await waitForJournalQueue()
    expect(await journal.readJournalEntry(JOURNAL_KEY)).not.toBeNull()
  })

  it('journal identique au serveur (déjà acquitté, quelle que soit la révision) : rien proposé, entrée effacée', async () => {
    serve(DOCUMENT, 3)
    await open()
    // Plantage entre la réponse du serveur et l'effacement : l'entrée décrit l'état enregistré.
    await journal.writeJournalEntry({
      ...JOURNAL_KEY,
      seq: 99,
      baseRevision: 2,
      savedAt: Date.now(),
      ...(() => {
        const payload = buildSavePayload(state())
        return {
          document: payload.document,
          scene: payload.scene,
          layout: toPersistedLayout(payload.layout),
          flagBindings: payload.flagBindings,
        }
      })(),
    })
    state().resetGraph()
    serve(DOCUMENT, 4)
    await open()

    await vi.waitFor(async () => expect(await journal.readJournalEntry(JOURNAL_KEY)).toBeNull())
    expect(state().journalRecovery).toBeNull()
  })

  it('journal d’avant une montée de version, déjà enregistré : pas de faux conflit, entrée effacée', async () => {
    await crashWhileSaving()
    const written = vi.mocked(journal.writeJournalEntry).mock.calls.at(-1)![0]
    await journal.writeJournalEntry({
      ...written,
      document: { ...written.document, schemaVersion: '1.1.0' },
    })
    // Le PUT était passé ; seule sa réponse s'est perdue avec l'onglet.
    serve(written.document, 4)
    await open()

    await vi.waitFor(async () => expect(await journal.readJournalEntry(JOURNAL_KEY)).toBeNull())
    expect(state().journalRecovery).toBeNull()
  })

  it('invité : rien écrit à l’enregistrement, rien proposé à l’ouverture', async () => {
    await crashWhileSaving()
    useAuthStore.setState({ user: { id: 'g', username: 'g', role: 'guest' } as never })
    vi.mocked(journal.writeJournalEntry).mockClear()

    serve(DOCUMENT, 3)
    await open()
    editLine('START', 'Invité')
    await state().saveDialogue().catch(() => undefined)
    await waitForJournalQueue()

    expect(journal.writeJournalEntry).not.toHaveBeenCalled()
    expect(state().journalRecovery).toBeNull()
  })

  it('lecture seule : rien écrit, rien proposé', async () => {
    await crashWhileSaving()
    vi.mocked(journal.writeJournalEntry).mockClear()
    vi.mocked(documentsAPI.getDocument).mockResolvedValue({
      document: DOCUMENT,
      schemaVersion: '1.2.0',
      revision: 3,
      capabilities: { can_read: true, can_edit: false, can_delete: false, is_owner: false },
    })
    await open()
    await waitForJournalQueue()

    expect(state().journalRecovery).toBeNull()
    expect(await journal.readJournalEntry(JOURNAL_KEY)).not.toBeNull()
  })
})

const FLAGS = [{ flagId: 'met_korga', type: 'bool' as const, initialValue: false }]
const SERVER_FLAGS = [{ flagId: 'srv_flag', type: 'bool' as const, initialValue: true }]

/** Plantage d'un enregistrement qui touchait aussi titre, fiche et flags. */
async function crashWithHeaderChanges() {
  serve(DOCUMENT, 3)
  await open()
  editLine('START', LOST_LINE)
  state().setDocumentTitle('Titre perdu')
  state().updateScene((sheet) => ({ ...sheet, brief: 'Brief perdu.' }))
  state().setDialogueFlagBindings(FLAGS)
  const lostScene = state().scene
  vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(NETWORK_ERROR())
  await expect(state().saveDialogue()).rejects.toThrow()
  state().resetGraph()
  return lostScene
}

/** Fiche de scène telle que le serveur la renverrait, écrite par un autre client. */
async function serverSceneSheet(brief: string) {
  serve(DOCUMENT, 3)
  await open('autre')
  state().updateScene((sheet) => ({ ...sheet, brief }))
  const scene = state().scene
  state().resetGraph()
  vi.mocked(journal.writeJournalEntry).mockClear()
  vi.mocked(documentsAPI.putDocument).mockClear()
  return scene
}

describe('reprise : ce qui est gardé', () => {
  it('banderole en attente : un enregistrement d’autre chose ne touche pas à l’entrée retrouvée', async () => {
    await crashWhileSaving()
    serve(DOCUMENT, 3)
    await open()
    await vi.waitFor(() => expect(state().journalRecovery).not.toBeNull())
    const recovered = await journal.readJournalEntry(JOURNAL_KEY)
    vi.mocked(journal.writeJournalEntry).mockClear()

    editLine('node-a', 'Autre chose')
    await state().saveDialogue()
    await waitForJournalQueue()

    expect(documentsAPI.putDocument).toHaveBeenCalled()
    expect(journal.writeJournalEntry).not.toHaveBeenCalled()
    expect(await journal.readJournalEntry(JOURNAL_KEY)).toEqual(recovered)
    expect(state().journalRecovery).not.toBeNull()

    state().resumeJournal()
    expect(lineOf('START')).toBe(LOST_LINE)
    await state().saveDialogue()
    await waitForJournalQueue()
    expect(await journal.readJournalEntry(JOURNAL_KEY)).toBeNull()
  })

  it('banderole en attente puis Écarter : l’entrée retrouvée est effacée, rien d’autre', async () => {
    await crashWhileSaving()
    serve(DOCUMENT, 3)
    await open()
    await vi.waitFor(() => expect(state().journalRecovery).not.toBeNull())
    editLine('node-a', 'Autre chose')
    await state().saveDialogue()

    state().discardJournalRecovery()
    await waitForJournalQueue()
    expect(await journal.readJournalEntry(JOURNAL_KEY)).toBeNull()
    expect(lineOf('START')).toBe(SERVER_LINE)
    expect(lineOf('node-a')).toBe('Autre chose')
  })

  it('document acquitté, layout perdu : proposé sans la ligne de conflit', async () => {
    serve(DOCUMENT, 3)
    await open()
    editLine('START', LOST_LINE)
    state().updateNodePosition('START', { x: 140, y: 60 })
    vi.mocked(documentsAPI.putLayout).mockRejectedValueOnce(NETWORK_ERROR())
    await expect(state().saveDialogue()).rejects.toThrow()
    const savedDocument = vi.mocked(documentsAPI.putDocument).mock.calls[0][1].document
    state().resetGraph()

    serve(savedDocument, 4)
    await open()
    await vi.waitFor(() => expect(state().journalRecovery).not.toBeNull())
    expect(state().journalRecovery).toMatchObject({ conflict: false })
  })

  it.each([
    ['sans conflit', 3, DOCUMENT, FLAGS],
    [
      'avec conflit : les flags du serveur restent à côté',
      5,
      { ...DOCUMENT, title: 'Titre serveur', dialogueFlags: SERVER_FLAGS },
      [...FLAGS, ...SERVER_FLAGS],
    ],
  ])(
    'titre, fiche et flags modifiés par l’enregistrement perdu : repris et envoyés (%s)',
    async (_name, revision, serverDocument, flags) => {
      const lostScene = await crashWithHeaderChanges()
      serve(serverDocument as Record<string, unknown>, revision)
      await open()
      await vi.waitFor(() => expect(state().journalRecovery).not.toBeNull())
      expect(state().journalRecovery?.conflict).toBe(revision > 3)

      state().resumeJournal()
      await state().saveDialogue()
      const body = vi.mocked(documentsAPI.putDocument).mock.calls.at(-1)?.[1]
      expect(body?.revision).toBe(revision)
      expect(body?.document.title).toBe('Titre perdu')
      expect(body?.document.scene).toEqual(lostScene)
      expect(body?.document.dialogueFlags).toEqual(flags)
    },
  )

  it('titre, fiche et flags non touchés par l’enregistrement perdu : ceux, plus récents, du serveur restent', async () => {
    const serverScene = await serverSceneSheet('Brief du serveur.')
    await crashWhileSaving()
    serve(
      { ...DOCUMENT, title: 'Titre serveur', scene: serverScene, dialogueFlags: SERVER_FLAGS },
      5,
    )
    await open()
    await vi.waitFor(() => expect(state().journalRecovery).not.toBeNull())

    state().resumeJournal()
    expect(lineOf('START')).toBe(LOST_LINE)
    expect(state().scene).toEqual(serverScene)
    expect(state().dialogueFlagBindings).toEqual(SERVER_FLAGS)
    expect(state()).toMatchObject({ sceneDirty: false, titleDirty: false, flagsDirty: false })

    await state().saveDialogue()
    const body = vi.mocked(documentsAPI.putDocument).mock.calls.at(-1)?.[1]
    expect(body?.document.title).toBe('Titre serveur')
    expect(body?.document.scene).toBeUndefined()
    expect(body?.document.dialogueFlags).toEqual(SERVER_FLAGS)
    expect((body?.document.nodes as Array<{ line: string }>)[0].line).toBe(LOST_LINE)
  })
})

describe('reprise : ce que l’enregistrement suivant sait', () => {
  it('titre, fiche et flags perdus puis repris : ils restent à enregistrer', async () => {
    await crashWithHeaderChanges()
    await open()
    await vi.waitFor(() => expect(state().journalRecovery).not.toBeNull())

    state().resumeJournal()
    expect(state()).toMatchObject({ titleDirty: true, sceneDirty: true, flagsDirty: true, hasUnsavedChanges: true })
    expect(state().document?.title).toBe('Titre perdu')
    expect(state().scene?.brief).toBe('Brief perdu.')
    expect(state().dialogueFlagBindings).toEqual(FLAGS)
  })

  it('autre scène ouverte pendant la lecture du journal : rien ne s’y propose', async () => {
    await crashWhileSaving()
    await open()
    await open('scene-b')
    await waitForJournalQueue()
    await waitForJournalQueue()
    expect(state()).toMatchObject({ documentId: 'scene-b', journalRecovery: null })
  })
})

describe('contenu journalisé', () => {
  it('rien à copier : scène à jour, ou saisie que l’enregistrement en vol a déjà copiée', async () => {
    serve(DOCUMENT, 3)
    await open()
    expect(pendingJournalEntry(state())).toBeNull()
    editLine('START', LOST_LINE)
    expect(pendingJournalEntry(state())).toMatchObject({ ...JOURNAL_KEY, baseRevision: 3 })
    let answer!: (value: { revision: number }) => void
    vi.mocked(documentsAPI.putDocument).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    const saved = state().saveDialogue()
    expect(state().hasUnsavedChanges).toBe(true)
    expect(pendingJournalEntry(state())).toBeNull()
    editLine('START', '« Entre. Vite. »')
    expect(pendingJournalEntry(state())).toMatchObject({ document: { nodes: [{ line: '« Entre. Vite. »' }, {}] } })
    answer({ revision: 4 })
    await saved
  })

  it('inventaire : le corps du PUT et l’entrée du même enregistrement sont égaux, champ par champ', async () => {
    serve(DOCUMENT, 3)
    await open()
    editLine('START', LOST_LINE)
    state().updateNodePosition('node-a', { x: 560, y: 40 })
    state().setDocumentTitle('Atelier du cartographe')
    state().updateScene((sheet) => ({ ...sheet, brief: 'Un atelier encombré de cartes.' }))
    state().setDialogueFlagBindings([{ flagId: 'met_korga', type: 'bool', initialValue: false }])

    await state().saveDialogue()

    expect(journal.writeJournalEntry).toHaveBeenCalledTimes(1)
    const entry = vi.mocked(journal.writeJournalEntry).mock.calls[0][0]
    const documentBody = vi.mocked(documentsAPI.putDocument).mock.calls[0][1]
    const layoutBody = vi.mocked(documentsAPI.putLayout).mock.calls[0][1]

    expect(entry.baseRevision).toBe(documentBody.revision)
    expect(documentBody.document).toEqual({ ...entry.document, scene: entry.scene })
    expect(Object.keys(documentBody.document).sort()).toEqual(
      Object.keys({ ...entry.document, scene: entry.scene }).sort(),
    )
    expect(layoutBody.layout).toEqual(entry.layout)
    expect(entry.flagBindings).toEqual(state().dialogueFlagBindings)
    expect(entry.document.dialogueFlags).toEqual([
      { flagId: 'met_korga', type: 'bool', initialValue: false },
    ])
  })

  it('rafale sur Voknir : aucune écriture pendant la frappe, une seule à l’enregistrement', async () => {
    serve(voknir as unknown as Record<string, unknown>, 1)
    vi.mocked(documentsAPI.getLayout).mockResolvedValue({ layout: {}, revision: 1 })
    await open('voknir')
    const ids = state()
      .nodes.filter((n) => n.type !== 'testNode' && typeof n.data?.line === 'string')
      .map((n) => n.id)
    expect(ids.length).toBeGreaterThan(30)

    for (let i = 0; i < 30; i++) editLine(ids[i], `Frappe ${i}`)
    expect(journal.writeJournalEntry).not.toHaveBeenCalled()

    await state().saveDialogue()
    expect(journal.writeJournalEntry).toHaveBeenCalledTimes(1)
  })
})
