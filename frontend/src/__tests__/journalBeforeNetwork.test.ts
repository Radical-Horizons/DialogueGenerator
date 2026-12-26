/**
 * Story 20.27 lot B : aucune frappe perdue, onglet fermé ou navigateur tué compris. Le journal
 * local (20.28) capte la modification avant le réseau, et non plus seulement au départ d'un PUT :
 * une frappe faite pendant un PUT en vol, ou dans la fenêtre d'autosave, se reprend à la
 * réouverture. Journal réel (fake-indexeddb) ; seul le serveur est simulé.
 */
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Node } from 'reactflow'
import * as documentsAPI from '../api/documents'
import * as graphAPI from '../api/graph'
import { useAuthStore } from '../store/authStore'
import { useGraphStore } from '../store/graphStore'
import { JOURNAL_WRITE_DELAY_MS } from '../store/graphJournalWriter'
import * as journal from '../utils/graphJournal'

vi.mock('../api/documents', () => ({
  getDocument: vi.fn(),
  getLayout: vi.fn(),
  putDocument: vi.fn(),
  putLayout: vi.fn(),
  putDocumentKeepalive: vi.fn(),
  putLayoutKeepalive: vi.fn(),
}))
vi.mock('../api/graph', () => ({
  validateGraph: vi.fn(),
}))

const ACCOUNT = { id: 'ana', username: 'ana', role: 'writer', is_active: true } as const
const INITIAL_AUTH = { ...useAuthStore.getState(), user: ACCOUNT }
const DOC_ID = 'scene-journal'
const JOURNAL_KEY = { userId: ACCOUNT.id, documentId: DOC_ID }
const SERVER_LINE = '« Entre. »'
const SENT_LINE = '« Entre, vite. »'
const LOST_LINE = '« Entre, et ferme derrière toi. »'

const DOCUMENT = {
  schemaVersion: '1.2.0',
  title: 'Atelier',
  nodes: [
    { id: 'START', speaker: 'Korga', line: SERVER_LINE, nextNode: 'node-a' },
    { id: 'node-a', speaker: 'Korga', line: '« Assieds-toi. »' },
  ],
}
const LAYOUT = { nodes: { START: { x: 0, y: 0 }, 'node-a': { x: 0, y: 200 } } }

const state = () => useGraphStore.getState()

async function open() {
  vi.mocked(documentsAPI.getDocument).mockResolvedValue({ document: DOCUMENT, schemaVersion: '1.2.0', revision: 3 })
  state().incrementLoadSeq()
  await state().loadDialogueByDocumentId(DOC_ID)
}

function editLine(id: string, line: string) {
  const node = state().nodes.find((n) => n.id === id) as Node
  state().updateNode(id, { data: { ...node.data, line } })
}

function journaledLine(entry: journal.JournalEntry | null): string | undefined {
  const nodes = (entry?.document as { nodes?: Array<{ id: string; line?: string }> } | undefined)?.nodes
  return nodes?.find((n) => n.id === 'START')?.line
}

async function settle(ms = JOURNAL_WRITE_DELAY_MS + 100) {
  await new Promise((resolve) => setTimeout(resolve, ms))
  await journal.readJournalEntry({ ...JOURNAL_KEY, documentId: '__flush__' })
}

const hungPuts: Array<(error: Error) => void> = []

/** PUT qui ne revient pas tant que le test ne l'a pas lâché : réseau lent, puis onglet fermé. */
function hangPuts() {
  vi.mocked(documentsAPI.putDocument).mockImplementation(
    () => new Promise((_, reject) => hungPuts.push(reject)),
  )
}

function hideTab() {
  Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}

beforeEach(async () => {
  await journal.resetGraphJournalForTests()
  vi.stubGlobal('indexedDB', new IDBFactory())
  vi.clearAllMocks()
  state().resetGraph()
  useAuthStore.setState(INITIAL_AUTH, true)
  vi.mocked(documentsAPI.getLayout).mockResolvedValue({ layout: LAYOUT, revision: 1 })
  vi.mocked(documentsAPI.putLayout).mockResolvedValue({ revision: 2 })
  vi.mocked(graphAPI.validateGraph).mockResolvedValue({ errors: [], warnings: [] } as never)
})

afterEach(async () => {
  // La file d'enregistrement est celle du module : un PUT resté pendu bloquerait le test suivant.
  for (const reject of hungPuts.splice(0)) reject(new Error('Network Error'))
  await settle(0)
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
  await journal.resetGraphJournalForTests()
  vi.unstubAllGlobals()
})

describe('journal local : la frappe est gardée avant le réseau', () => {
  it('une frappe faite pendant un PUT en vol est dans le journal sans attendre le PUT suivant', async () => {
    await open()
    hangPuts()
    editLine('START', SENT_LINE)
    void state().saveDialogue().catch(() => undefined)
    await settle(0)
    expect(journaledLine(await journal.readJournalEntry(JOURNAL_KEY))).toBe(SENT_LINE)

    editLine('START', LOST_LINE)
    await settle()

    expect(journaledLine(await journal.readJournalEntry(JOURNAL_KEY))).toBe(LOST_LINE)
  })

  it('une frappe jamais envoyée est dans le journal dès que l’onglet passe en arrière-plan', async () => {
    await open()
    editLine('START', LOST_LINE)
    hideTab()
    await journal.readJournalEntry({ ...JOURNAL_KEY, documentId: '__flush__' })

    expect(journaledLine(await journal.readJournalEntry(JOURNAL_KEY))).toBe(LOST_LINE)
  })

  it('après le plantage, la réouverture propose la frappe perdue', async () => {
    await open()
    hangPuts()
    editLine('START', SENT_LINE)
    void state().saveDialogue().catch(() => undefined)
    editLine('START', LOST_LINE)
    await settle()

    // Onglet tué : rien n'est revenu du serveur, la page repart de zéro.
    state().resetGraph()
    await open()
    await settle(0)

    expect(state().journalRecovery?.documentId).toBe(DOC_ID)
    expect(journaledLine(await journal.readJournalEntry(JOURNAL_KEY))).toBe(LOST_LINE)
  })

  it('un PUT acquitté efface le journal même si la frappe a été journalisée avant lui', async () => {
    await open()
    vi.mocked(documentsAPI.putDocument).mockResolvedValue({ revision: 4 })
    editLine('START', LOST_LINE)
    await settle()
    await state().saveDialogue()
    await settle(0)

    expect(await journal.readJournalEntry(JOURNAL_KEY)).toBeNull()
  })
})
