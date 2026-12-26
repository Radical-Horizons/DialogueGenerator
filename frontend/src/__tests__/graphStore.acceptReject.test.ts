/**
 * Tests unitaires pour accept/reject nodes dans graphStore (Story 1.4).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useGraphStore } from '@/store/graphStore'
import { useTemplateSessionStore } from '@/store/templateSessionStore'
import * as graphAPI from '@/api/graph'
import * as documentsAPI from '@/api/documents'
import { markNodeDeleted } from '@/api/llmUsage'
import type { Node } from 'reactflow'

vi.mock('@/api/graph', () => ({
  acceptNode: vi.fn(),
  rejectNode: vi.fn(),
  generateNode: vi.fn(),
  detectContextDropping: vi.fn(),
  validateGraph: vi.fn(),
}))

vi.mock('@/api/documents', () => ({
  putDocument: vi.fn(),
  putLayout: vi.fn(),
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

vi.mock('@/store/toastStore', () => ({
  toastManager: { show: vi.fn() },
}))

const nameDialogue = () =>
  useGraphStore.setState((state) => ({
    dialogueMetadata: { ...state.dialogueMetadata, filename: 'test-dialogue.json' },
  }))

describe('graphStore - Accept/Reject Nodes (Story 1.4)', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    useTemplateSessionStore.getState().setContextDroppingRulesOverlay(null)
    useTemplateSessionStore.getState().setContextDroppingWarning(null)
    vi.clearAllMocks()
    useGraphStore.setState({
      documentId: 'test-dialogue.json',
      document: { schemaVersion: '1.1.0', nodes: [] },
      layout: { nodes: {} },
      documentRevision: 1,
      layoutRevision: 1,
    })
    vi.mocked(documentsAPI.putDocument).mockResolvedValue({ revision: 2 })
    vi.mocked(documentsAPI.putLayout).mockResolvedValue({ revision: 2 })
    vi.mocked(graphAPI.validateGraph).mockResolvedValue({
      errors: [],
      warnings: [],
      valid: true,
    })
  })

  describe('acceptNode', () => {
    it('should mark node as accepted and call API', async () => {
      const pendingNode: Node = {
        id: 'node-1',
        type: 'dialogueNode',
        position: { x: 0, y: 0 },
        data: {
          id: 'node-1',
          speaker: 'Test',
          line: 'Test line',
          status: 'pending' as const,
        },
      }
      useGraphStore.getState().addNode(pendingNode)
      nameDialogue()
      vi.mocked(graphAPI.acceptNode).mockResolvedValue(undefined)

      await useGraphStore.getState().acceptNode('node-1')

      const node = useGraphStore.getState().nodes.find((n) => n.id === 'node-1')
      expect(node?.data.status).toBe('accepted')
      expect(graphAPI.acceptNode).toHaveBeenCalledWith('test-dialogue.json', 'node-1')
      expect(documentsAPI.putDocument).toHaveBeenCalled()
    })

    it('déjà gardée : ni appel ni enregistrement', async () => {
      useGraphStore.getState().addNode({
        id: 'n1',
        type: 'dialogueNode',
        position: { x: 0, y: 0 },
        data: { id: 'n1', status: 'accepted' },
      })
      await useGraphStore.getState().acceptNode('n1')
      expect(graphAPI.acceptNode).not.toHaveBeenCalled()
      expect(documentsAPI.putDocument).not.toHaveBeenCalled()
    })

    it('should throw error if node not found', async () => {
      await expect(useGraphStore.getState().acceptNode('non-existent')).rejects.toThrow(
        'Nœud non-existent introuvable',
      )
    })

    it('should rollback status to pending and show toast when saveDialogue fails', async () => {
      const pendingNode: Node = {
        id: 'node-1',
        type: 'dialogueNode',
        position: { x: 0, y: 0 },
        data: {
          id: 'node-1',
          speaker: 'Test',
          line: 'Test line',
          status: 'pending' as const,
        },
      }
      useGraphStore.getState().addNode(pendingNode)
      nameDialogue()
      vi.mocked(graphAPI.acceptNode).mockResolvedValue(undefined)
      vi.mocked(documentsAPI.putDocument).mockRejectedValue(new Error('Save failed'))

      await expect(useGraphStore.getState().acceptNode('node-1')).rejects.toThrow('Save failed')

      const node = useGraphStore.getState().nodes.find((n) => n.id === 'node-1')
      expect(node?.data.status).toBe('pending')
      const { toastManager } = await import('@/store/toastStore')
      expect(toastManager.show).toHaveBeenCalledWith(
        'Impossible de sauvegarder l\u2019acceptation. Réessayez.',
        'error',
        5000,
      )
    })
  })

  describe('rejectNode', () => {
    it('coût non marqué comme rejeté : le rejet vaut quand même', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      vi.mocked(markNodeDeleted).mockRejectedValueOnce(new Error('usage'))
      vi.mocked(graphAPI.rejectNode).mockResolvedValue(undefined)
      nameDialogue()
      useGraphStore.getState().addNode({
        id: 'n1',
        type: 'dialogueNode',
        position: { x: 0, y: 0 },
        data: { id: 'n1', status: 'pending' },
      })
      await useGraphStore.getState().rejectNode('n1')
      expect(markNodeDeleted).toHaveBeenCalledWith('n1', 'test-dialogue.json')
      expect(useGraphStore.getState().nodes).toHaveLength(0)
      expect(warn).toHaveBeenCalledWith('mark-node-deleted non-critique:', expect.any(Error))
      warn.mockRestore()
    })

    it('should remove node, call API and saveDialogue (persist removal)', async () => {
      const pendingNode: Node = {
        id: 'node-1',
        type: 'dialogueNode',
        position: { x: 0, y: 0 },
        data: {
          id: 'node-1',
          speaker: 'Test',
          line: 'Test line',
          status: 'pending' as const,
        },
      }
      const otherNode: Node = {
        id: 'END',
        type: 'endNode',
        position: { x: 100, y: 0 },
        data: { id: 'END', line: '' },
      }
      useGraphStore.getState().addNode(pendingNode)
      useGraphStore.getState().addNode(otherNode)
      nameDialogue()
      vi.mocked(graphAPI.rejectNode).mockResolvedValue(undefined)

      await useGraphStore.getState().rejectNode('node-1')

      expect(useGraphStore.getState().nodes.find((n) => n.id === 'node-1')).toBeUndefined()
      expect(graphAPI.rejectNode).toHaveBeenCalledWith('test-dialogue.json', 'node-1')
      expect(documentsAPI.putDocument).toHaveBeenCalled()
    })

    it('should throw error if node not found', async () => {
      await expect(useGraphStore.getState().rejectNode('non-existent')).rejects.toThrow(
        'Nœud non-existent introuvable',
      )
    })

    it('should not modify state and throw when reject API fails', async () => {
      const pendingNode: Node = {
        id: 'node-1',
        type: 'dialogueNode',
        position: { x: 0, y: 0 },
        data: {
          id: 'node-1',
          speaker: 'Test',
          line: 'Test line',
          status: 'pending' as const,
        },
      }
      useGraphStore.getState().addNode(pendingNode)
      nameDialogue()
      vi.mocked(graphAPI.rejectNode).mockRejectedValue(new Error('Network error'))

      await expect(useGraphStore.getState().rejectNode('node-1')).rejects.toThrow('Network error')

      expect(useGraphStore.getState().nodes.find((n) => n.id === 'node-1')).toBeDefined()
      expect(documentsAPI.putDocument).not.toHaveBeenCalled()
    })

    it('should clean parent targetNode when rejecting node referenced by choice', async () => {
      const parent: Node = {
        id: 'parent-1',
        type: 'dialogueNode',
        position: { x: 0, y: 0 },
        data: {
          id: 'parent-1',
          speaker: 'Parent',
          line: 'Ligne',
          choices: [{ text: 'Choix 1', targetNode: 'child-1' }],
        },
      }
      const child: Node = {
        id: 'child-1',
        type: 'dialogueNode',
        position: { x: 200, y: 0 },
        data: {
          id: 'child-1',
          speaker: 'Child',
          line: 'Ligne',
          status: 'pending' as const,
        },
      }
      useGraphStore.getState().addNode(parent)
      useGraphStore.getState().addNode(child)
      nameDialogue()
      vi.mocked(graphAPI.rejectNode).mockResolvedValue(undefined)

      await useGraphStore.getState().rejectNode('child-1')

      expect(useGraphStore.getState().nodes.find((n) => n.id === 'child-1')).toBeUndefined()
      const p = useGraphStore.getState().nodes.find((n) => n.id === 'parent-1')
      const choices = (p?.data?.choices ?? []) as Array<{
        text: string
        targetNode?: string
      }>
      expect(choices.some((c) => c.targetNode === 'child-1')).toBe(false)
      expect(choices[0]?.targetNode).toBeUndefined()
    })

    it('should clean parent nextNode when rejecting node referenced by nextNode', async () => {
      const parent: Node = {
        id: 'parent-2',
        type: 'dialogueNode',
        position: { x: 0, y: 0 },
        data: {
          id: 'parent-2',
          speaker: 'Parent',
          line: 'Ligne',
          nextNode: 'child-2',
        },
      }
      const child: Node = {
        id: 'child-2',
        type: 'dialogueNode',
        position: { x: 200, y: 0 },
        data: {
          id: 'child-2',
          speaker: 'Child',
          line: 'Ligne',
          status: 'pending' as const,
        },
      }
      useGraphStore.getState().addNode(parent)
      useGraphStore.getState().addNode(child)
      nameDialogue()
      vi.mocked(graphAPI.rejectNode).mockResolvedValue(undefined)

      await useGraphStore.getState().rejectNode('child-2')

      expect(useGraphStore.getState().nodes.find((n) => n.id === 'child-2')).toBeUndefined()
      const p = useGraphStore.getState().nodes.find((n) => n.id === 'parent-2')
      expect((p?.data as { nextNode?: string })?.nextNode).toBeUndefined()
    })
  })

  describe('generateFromNode - pending status', () => {
    it('should mark generated nodes as pending when a single node is generated', async () => {
      const parentNode: Node = {
        id: 'parent-1',
        type: 'dialogueNode',
        position: { x: 0, y: 0 },
        data: { id: 'parent-1', speaker: 'Parent', line: 'Parent line' },
      }
      useGraphStore.getState().addNode(parentNode)
      vi.mocked(graphAPI.generateNode).mockResolvedValue({
        node: {
          id: 'generated-1',
          type: 'dialogueNode',
          speaker: 'Generated',
          line: 'Generated line',
        },
        nodes: undefined,
        suggested_connections: [],
        parent_node_id: 'parent-1',
      })

      await useGraphStore.getState().generateFromNode('parent-1', 'instructions', {})

      const generatedNode = useGraphStore.getState().nodes.find((n) => n.id === 'generated-1')
      expect(generatedNode?.data.status).toBe('pending')
    })

    it('should mark generated nodes as accepted when multiple nodes are generated', async () => {
      const parentNode: Node = {
        id: 'parent-1',
        type: 'dialogueNode',
        position: { x: 0, y: 0 },
        data: {
          id: 'parent-1',
          speaker: 'Parent',
          line: 'Parent line',
          choices: [
            { text: 'Choix 1', targetNode: undefined },
            { text: 'Choix 2', targetNode: undefined },
          ],
        },
      }
      useGraphStore.getState().addNode(parentNode)
      vi.mocked(graphAPI.generateNode).mockResolvedValue({
        node: undefined,
        nodes: [
          {
            id: 'generated-1',
            type: 'dialogueNode',
            speaker: 'PNJ',
            line: 'Réponse 1',
          },
          {
            id: 'generated-2',
            type: 'dialogueNode',
            speaker: 'PNJ',
            line: 'Réponse 2',
          },
        ],
        suggested_connections: [
          {
            from: 'parent-1',
            to: 'generated-1',
            via_choice_index: 0,
            connection_type: 'choice',
          },
          {
            from: 'parent-1',
            to: 'generated-2',
            via_choice_index: 1,
            connection_type: 'choice',
          },
        ],
        parent_node_id: 'parent-1',
      })

      await useGraphStore.getState().generateFromNode('parent-1', 'instructions', {})

      const node1 = useGraphStore.getState().nodes.find((n) => n.id === 'generated-1')
      const node2 = useGraphStore.getState().nodes.find((n) => n.id === 'generated-2')
      expect(node1?.data.status).toBe('accepted')
      expect(node2?.data.status).toBe('accepted')
    })
  })
})
