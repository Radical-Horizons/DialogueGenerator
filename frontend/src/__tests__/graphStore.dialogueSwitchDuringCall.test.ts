/**
 * Une réponse asynchrone (LLM, accept, reject) n'est jamais appliquée à un autre
 * dialogue que celui de la demande : les ids de nœuds (`START`…) s'y répètent.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import type { Edge, Node } from 'reactflow'
import { useGraphStore } from '@/store/graphStore'
import { useTemplateSessionStore } from '@/store/templateSessionStore'
import * as graphAPI from '@/api/graph'
import { markNodeDeleted } from '@/api/llmUsage'
import { toastManager } from '@/components/shared/Toast'

vi.mock('@/api/graph', () => ({
  acceptNode: vi.fn(),
  rejectNode: vi.fn(),
  regenerateNode: vi.fn(),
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

vi.mock('@/components/shared/Toast', () => ({
  toastManager: { show: vi.fn() },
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

const regenerated = {
  node: { id: 'REPONSE', speaker: 'PNJ', line: 'Texte régénéré pour le dialogue A' },
  suggested_connections: [],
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
    useTemplateSessionStore.getState().setContextDroppingRulesOverlay(null)
    vi.mocked(graphAPI.validateGraph).mockResolvedValue({ errors: [], warnings: [], valid: true })
    openDialogue('dialogue-a', 'A')
  })

  describe('regenerateNode', () => {
    it("n'écrase pas le nœud de même id de l'autre dialogue, et le dit", async () => {
      const call = deferred<typeof regenerated>()
      vi.mocked(graphAPI.regenerateNode).mockReturnValue(call.promise)

      const pending = useGraphStore.getState().regenerateNode('REPONSE', 'Plus sombre')
      await vi.waitFor(() => expect(graphAPI.regenerateNode).toHaveBeenCalled())
      openDialogue('dialogue-b', 'B')
      const before = snapshotOfOpenDialogue()
      call.resolve(regenerated)
      await pending

      expect(snapshotOfOpenDialogue()).toEqual(before)
      expect(shownMessages()).toContain('dialogue-a')
      expect(shownMessages()).toMatch(/n’a pas été appliquée/)
    })

    it("ne l'applique pas non plus quand le graphe est remplacé sans nouvelle séquence", async () => {
      const call = deferred<typeof regenerated>()
      vi.mocked(graphAPI.regenerateNode).mockReturnValue(call.promise)

      const pending = useGraphStore.getState().regenerateNode('REPONSE', 'Plus sombre')
      await vi.waitFor(() => expect(graphAPI.regenerateNode).toHaveBeenCalled())
      useGraphStore.setState({ documentId: 'dialogue-b', nodes: dialogueNodes('B') })
      call.resolve(regenerated)
      await pending

      expect(useGraphStore.getState().nodes[1].data.line).toBe('B : réponse')
    })

    it("après un échec tardif, nomme le dialogue et laisse la génération de l'autre en cours", async () => {
      const call = deferred<typeof regenerated>()
      vi.mocked(graphAPI.regenerateNode).mockReturnValue(call.promise)

      const pending = useGraphStore.getState().regenerateNode('REPONSE', 'Plus sombre')
      await vi.waitFor(() => expect(graphAPI.regenerateNode).toHaveBeenCalled())
      openDialogue('dialogue-b', 'B')
      useGraphStore.setState({ isGenerating: true })
      call.reject(new Error('délai dépassé'))
      await expect(pending).resolves.toBeUndefined()

      expect(useGraphStore.getState().isGenerating).toBe(true)
      expect(shownMessages()).toContain('dialogue-a')
    })

    it("dit que le nœud a disparu quand il est supprimé pendant l'appel", async () => {
      const call = deferred<typeof regenerated>()
      vi.mocked(graphAPI.regenerateNode).mockReturnValue(call.promise)

      const pending = useGraphStore.getState().regenerateNode('REPONSE', 'Plus sombre')
      await vi.waitFor(() => expect(graphAPI.regenerateNode).toHaveBeenCalled())
      useGraphStore.getState().deleteNode('REPONSE')
      call.resolve(regenerated)
      await pending

      expect(useGraphStore.getState().nodes.map((n) => n.id)).toEqual(['START'])
      expect(useGraphStore.getState().isGenerating).toBe(false)
      expect(shownMessages()).toMatch(/supprimé/)
    })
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

  describe('rejectNode', () => {
    it("ne supprime pas le nœud de même id de l'autre dialogue", async () => {
      const call = deferred<void>()
      vi.mocked(graphAPI.rejectNode).mockReturnValue(call.promise)

      const pending = useGraphStore.getState().rejectNode('REPONSE')
      openDialogue('dialogue-b', 'B')
      const before = snapshotOfOpenDialogue()
      call.resolve()
      await pending

      expect(snapshotOfOpenDialogue()).toEqual(before)
      expect(markNodeDeleted).not.toHaveBeenCalled()
      expect(shownMessages()).toContain('dialogue-a')
    })
  })

  describe('acceptNode', () => {
    it("ne remet pas en attente le nœud de l'autre dialogue quand l'appel échoue", async () => {
      const call = deferred<void>()
      vi.mocked(graphAPI.acceptNode).mockReturnValue(call.promise)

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

    it("signale l'acceptation arrivée après le changement sans toucher l'autre dialogue", async () => {
      const call = deferred<void>()
      vi.mocked(graphAPI.acceptNode).mockReturnValue(call.promise)

      const pending = useGraphStore.getState().acceptNode('REPONSE')
      openDialogue('dialogue-b', 'B')
      const before = snapshotOfOpenDialogue()
      call.resolve()
      await pending

      expect(snapshotOfOpenDialogue()).toEqual(before)
      expect(shownMessages()).toContain('dialogue-a')
    })
  })
})
