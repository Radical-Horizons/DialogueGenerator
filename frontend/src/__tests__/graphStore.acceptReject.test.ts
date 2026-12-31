/**
 * Tests unitaires pour accept/reject nodes dans graphStore (Story 1.4).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useGraphStore } from '@/store/graphStore'
import { useTemplateSessionStore } from '@/store/templateSessionStore'
import * as graphAPI from '@/api/graph'
import * as documentsAPI from '@/api/documents'
import { markNodeDeleted } from '@/api/llmUsage'
import { toastManager, UNDO_TOAST_MS } from '@/store/toastStore'
import type { Node } from 'reactflow'
import { apiRefusal } from '../testFixtures/apiErrors'

vi.mock('@/api/graph', () => ({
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
  markNodeDeleted: vi.fn().mockResolvedValue([]),
}))

vi.mock('@/store/toastStore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/store/toastStore')>()),
  toastManager: { show: vi.fn(), remove: vi.fn() },
}))

const sentNodes = () =>
  vi.mocked(documentsAPI.putDocument).mock.calls.map(
    ([, body]) => (body.document as { nodes: Array<{ id: string; status?: string }> }).nodes,
  )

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
    it('garder pose le statut et l’enregistre, en un seul envoi', async () => {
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

      await useGraphStore.getState().acceptNode('node-1')

      const node = useGraphStore.getState().nodes.find((n) => n.id === 'node-1')
      expect(node?.data.status).toBe('accepted')
      expect(sentNodes()).toEqual([[expect.objectContaining({ id: 'node-1', status: 'accepted' })]])
      expect(useGraphStore.getState().hasUnsavedChanges).toBe(false)
    })

    it('déjà gardée : aucun enregistrement', async () => {
      useGraphStore.getState().addNode({
        id: 'n1',
        type: 'dialogueNode',
        position: { x: 0, y: 0 },
        data: { id: 'n1', status: 'accepted' },
      })
      await useGraphStore.getState().acceptNode('n1')
      expect(documentsAPI.putDocument).not.toHaveBeenCalled()
    })

    it('should throw error if node not found', async () => {
      await expect(useGraphStore.getState().acceptNode('non-existent')).rejects.toThrow(
        'Réplique non-existent introuvable',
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
      vi.mocked(documentsAPI.putDocument).mockRejectedValue(new Error('Save failed'))

      await expect(useGraphStore.getState().acceptNode('node-1')).rejects.toThrow('Save failed')

      const node = useGraphStore.getState().nodes.find((n) => n.id === 'node-1')
      expect(node?.data.status).toBe('pending')
      expect(toastManager.show).toHaveBeenCalledWith(
        "Réplique non gardée : la scène n'a pas pu être enregistrée. Réessayer.",
        'error',
        5000,
      )
    })
  })

  describe('rejectNode', () => {
    it('coût non marqué comme rejeté : le rejet vaut quand même', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      vi.mocked(markNodeDeleted).mockRejectedValueOnce(new Error('usage'))
      useGraphStore.getState().addNode({
        id: 'n1',
        type: 'dialogueNode',
        position: { x: 0, y: 0 },
        data: { id: 'n1', status: 'pending' },
      })
      await useGraphStore.getState().rejectNode('n1')
      expect(markNodeDeleted).toHaveBeenCalledWith('n1', 'test-dialogue.json')
      expect(useGraphStore.getState().nodes).toHaveLength(0)
      await vi.waitFor(() => expect(warn).toHaveBeenCalled())
      warn.mockRestore()
    })

    it('rejeter retire la réplique et enregistre la scène sans elle', async () => {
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

      await useGraphStore.getState().rejectNode('node-1')

      expect(useGraphStore.getState().nodes.find((n) => n.id === 'node-1')).toBeUndefined()
      expect(sentNodes()).toEqual([[expect.objectContaining({ id: 'END' })]])
    })

    it('should throw error if node not found', async () => {
      await expect(useGraphStore.getState().rejectNode('non-existent')).rejects.toThrow(
        'Réplique non-existent introuvable',
      )
    })

    it('coût marqué une fois le rejet enregistré, pas avant ; après un échec, par l’envoi suivant', async () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {})
      const pending = (id: string): Node => ({
        id,
        type: 'dialogueNode',
        position: { x: 0, y: 0 },
        data: { id, speaker: 'Test', line: 'Test line', status: 'pending' },
      })
      useGraphStore.getState().addNode(pending('node-1'))
      useGraphStore.getState().addNode(pending('node-2'))
      let answer!: (response: { revision: number }) => void
      vi.mocked(documentsAPI.putDocument).mockReturnValueOnce(new Promise((resolve) => { answer = resolve }))

      const rejecting = useGraphStore.getState().rejectNode('node-1')
      expect(useGraphStore.getState().nodes.map((n) => n.id)).toEqual(['node-2'])
      expect(toastManager.show).toHaveBeenCalledWith(
        'Réplique rejetée',
        'info',
        UNDO_TOAST_MS,
        [expect.objectContaining({ label: 'Annuler', hint: 'CTRL+Z' })],
        expect.anything(),
      )
      await vi.waitFor(() => expect(documentsAPI.putDocument).toHaveBeenCalledOnce())
      expect(markNodeDeleted).not.toHaveBeenCalled()
      answer({ revision: 2 })
      await rejecting
      expect(markNodeDeleted).toHaveBeenCalledExactlyOnceWith('node-1', 'test-dialogue.json')

      vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(apiRefusal('panne', { status: 500 }))
      await useGraphStore.getState().rejectNode('node-2')
      expect(useGraphStore.getState()).toMatchObject({ nodes: [], hasUnsavedChanges: true, lastSaveError: 'panne' })
      expect(markNodeDeleted).toHaveBeenCalledOnce()

      await useGraphStore.getState().saveDialogue()
      expect(markNodeDeleted).toHaveBeenCalledTimes(2)
      expect(markNodeDeleted).toHaveBeenLastCalledWith('node-2', 'test-dialogue.json')
      error.mockRestore()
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
