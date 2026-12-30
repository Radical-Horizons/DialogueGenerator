/**
 * Une réponse asynchrone (génération, enregistrement d'une réplique gardée ou rejetée) n'est jamais appliquée à un autre
 * dialogue que celui de la demande : les ids de nœuds (`START`…) s'y répètent.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import type { Edge, Node } from 'reactflow'
import { useGraphStore } from '@/store/graphStore'
import { useTemplateSessionStore } from '@/store/templateSessionStore'
import * as graphAPI from '@/api/graph'
import { putDocument } from '@/api/documents'
import { markNodeDeleted } from '@/api/llmUsage'
import { toastManager } from '../store/toastStore'

vi.mock('@/api/graph', () => ({
  generateNode: vi.fn(),
  detectContextDropping: vi.fn(),
  validateGraph: vi.fn(),
}))

vi.mock('@/api/documents', () => ({
  putDocument: vi.fn().mockResolvedValue({ revision: 2 }),
  putLayout: vi.fn().mockResolvedValue({ revision: 2 }),
}))

vi.mock('@/utils/graphJournal', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/graphJournal')>()),
  writeJournalEntry: vi.fn().mockResolvedValue(undefined),
  acknowledgeJournal: vi.fn().mockResolvedValue(undefined),
  readJournalEntry: vi.fn().mockResolvedValue(null),
  discardJournal: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/api/llmUsage', () => ({
  markNodeDeleted: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/store/toastStore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/store/toastStore')>()),
  toastManager: { show: vi.fn(), remove: vi.fn() },
}))

/** Mêmes ids dans les deux dialogues : seul le texte dit lequel est ouvert. */
function dialogueNodes(prefix: string): Node[] {
  return [
    {
      id: 'START',
      type: 'dialogueNode',
      position: { x: 0, y: 0 },
      data: {
        id: 'START',
        speaker: 'PNJ',
        line: `${prefix} : ouverture`,
        choices: [{ choiceId: 'c1', text: 'Continuer', targetNode: 'REPONSE' }],
      },
    },
    {
      id: 'REPONSE',
      type: 'dialogueNode',
      position: { x: 0, y: 300 },
      data: { id: 'REPONSE', speaker: 'PNJ', line: `${prefix} : réponse`, status: 'pending' },
    },
  ]
}

const EDGES: Edge[] = [
  { id: 'e1', source: 'START', target: 'REPONSE', data: { choiceIndex: 0 } },
]

function openDialogue(documentId: string, prefix: string): void {
  const loadSeq = useGraphStore.getState().incrementLoadSeq()
  const nodes = dialogueNodes(prefix)
  useGraphStore.getState().applyLoadResult({
    nodes,
    edges: EDGES,
    document: { schemaVersion: '1.1.0', nodes: [] },
    layout: { nodes: {} },
    metadata: { title: documentId, node_count: 2, edge_count: 1, filename: documentId },
    documentId,
    documentRevision: 1,
    layoutRevision: 1,
    acknowledgedLayout: null,
    acknowledgedScene: null,
    scene: null,
    canEditDocument: true,
    canDeleteDocument: false,
    loadSeq,
  })
}

/** Appel en vol, résolu ou rejeté quand le test le décide. */
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function shownMessages(): string {
  return vi.mocked(toastManager.show).mock.calls.map((call) => call[0]).join('\n')
}

function snapshotOfOpenDialogue() {
  const { nodes, edges, hasUnsavedChanges } = useGraphStore.getState()
  return structuredClone({ nodes, edges, hasUnsavedChanges })
}

const generated = {
  node: { id: 'SUITE', speaker: 'PNJ', line: 'Suite écrite pour le dialogue A' },
  suggested_connections: [],
  parent_node_id: 'REPONSE',
}

describe('dialogue changé pendant un appel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({ rejectedNodeIds: {} })
    useTemplateSessionStore.getState().setContextDroppingRulesOverlay(null)
    vi.mocked(graphAPI.validateGraph).mockResolvedValue({ errors: [], warnings: [], valid: true })
    openDialogue('dialogue-a', 'A')
  })

  describe('generateFromNode', () => {
    it("n'ajoute rien à l'autre dialogue et rejette avec un message explicite", async () => {
      const call = deferred<typeof generated>()
      vi.mocked(graphAPI.generateNode).mockReturnValue(call.promise)

      const pending = useGraphStore.getState().generateFromNode('REPONSE', '', {})
      await vi.waitFor(() => expect(graphAPI.generateNode).toHaveBeenCalled())
      openDialogue('dialogue-b', 'B')
      const before = snapshotOfOpenDialogue()
      call.resolve(generated)

      await expect(pending).rejects.toThrow(/dialogue-a.*n’a pas été appliquée/)
      expect(snapshotOfOpenDialogue()).toEqual(before)
    })

    it("n'ajoute rien non plus quand le graphe est remplacé sans nouvelle séquence", async () => {
      const call = deferred<typeof generated>()
      vi.mocked(graphAPI.generateNode).mockReturnValue(call.promise)

      const pending = useGraphStore.getState().generateFromNode('REPONSE', '', {})
      await vi.waitFor(() => expect(graphAPI.generateNode).toHaveBeenCalled())
      useGraphStore.setState({ documentId: 'dialogue-b', nodes: dialogueNodes('B') })
      call.resolve(generated)

      await expect(pending).rejects.toThrow(/n’a pas été appliquée/)
      expect(useGraphStore.getState().nodes.map((n) => n.id)).toEqual(['START', 'REPONSE'])
    })

    it("après un échec tardif, laisse la génération de l'autre dialogue en cours", async () => {
      const call = deferred<typeof generated>()
      vi.mocked(graphAPI.generateNode).mockReturnValue(call.promise)

      const pending = useGraphStore.getState().generateFromNode('REPONSE', '', {})
      await vi.waitFor(() => expect(graphAPI.generateNode).toHaveBeenCalled())
      openDialogue('dialogue-b', 'B')
      useGraphStore.setState({ isGenerating: true })
      call.reject(new Error('délai dépassé'))

      await expect(pending).rejects.toThrow('délai dépassé')
      expect(useGraphStore.getState().isGenerating).toBe(true)
    })
  })

  /** Enregistrement de la scène A en vol, le temps d'ouvrir la scène B. */
  function holdSave() {
    const call = deferred<{ revision: number }>()
    vi.mocked(putDocument).mockReturnValueOnce(call.promise)
    return call
  }

  describe('rejectNode', () => {
    it("rejet enregistré scène quittée : l'autre scène est intacte, le coût est marqué dans la sienne", async () => {
      const call = holdSave()
      const pending = useGraphStore.getState().rejectNode('REPONSE')
      openDialogue('dialogue-b', 'B')
      const before = snapshotOfOpenDialogue()
      call.resolve({ revision: 2 })
      await pending

      expect(snapshotOfOpenDialogue()).toEqual(before)
      expect(markNodeDeleted).toHaveBeenCalledExactlyOnceWith('REPONSE', 'dialogue-a')
    })

    it("scène quittée avant que l'envoi ne parte : aucun coût marqué tant qu'elle n'est pas enregistrée", async () => {
      const call = holdSave()
      const inFlight = useGraphStore.getState().saveDialogue()
      const pending = useGraphStore.getState().rejectNode('REPONSE')
      openDialogue('dialogue-b', 'B')
      call.resolve({ revision: 2 })
      await Promise.all([inFlight, pending])

      expect(vi.mocked(putDocument).mock.calls.map(([id]) => id)).toEqual(['dialogue-a', 'dialogue-b'])
      expect(markNodeDeleted).not.toHaveBeenCalled()
    })
  })

  describe('acceptNode', () => {
    it("ne remet pas en attente la réplique de l'autre scène quand l'enregistrement échoue", async () => {
      const call = holdSave()
      const pending = useGraphStore.getState().acceptNode('REPONSE')
      openDialogue('dialogue-b', 'B')
      useGraphStore.setState({
        nodes: dialogueNodes('B').map((n) => ({ ...n, data: { ...n.data, status: 'accepted' } })),
      })
      const before = snapshotOfOpenDialogue()
      call.reject(new Error('réseau'))

      await expect(pending).rejects.toThrow('réseau')
      expect(snapshotOfOpenDialogue()).toEqual(before)
      expect(shownMessages()).toContain('dialogue-a')
    })
  })
})
