/**
 * Changement de cible via ConnectionTargetSelect → connectNodes (store réel).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ConnectionTargetSelect } from '../components/graph/ConnectionTargetSelect'
import { useGraphStore } from '../store/graphStore'
import { buildSavePayload } from '../store/slices/persistenceSlice'
import { documentToGraph } from '../utils/documentToGraph'

vi.mock('../api/graph', () => ({
  loadGraph: vi.fn(),
  saveGraph: vi.fn(),
  saveGraphAndWrite: vi.fn(),
  generateNode: vi.fn(),
  validateGraph: vi.fn(),
  calculateLayout: vi.fn(),
}))

describe('ConnectionTargetSelect', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
  })

  it('variant choice: sélectionner une cible crée une arête de choix', async () => {
    const user = userEvent.setup()
    useGraphStore.getState().addNode({
      id: 'D1',
      type: 'dialogueNode',
      position: { x: 0, y: 0 },
      data: {
        id: 'D1',
        line: 'Hi',
        choices: [{ text: 'Go', choiceId: '__idx_0' }],
      },
    })
    useGraphStore.getState().addNode({
      id: 'T1',
      type: 'dialogueNode',
      position: { x: 100, y: 0 },
      data: { id: 'T1', line: 'Target line' },
    })

    render(
      <ConnectionTargetSelect
        variant="choice"
        dialogueNodeId="D1"
        choiceIndex={0}
        label="Cible"
        value=""
        data-testid="cts-choice"
      />
    )

    await user.click(screen.getByTestId('cts-choice').querySelector('div') as HTMLElement)
    await user.click(await screen.findByText(/Target line \(T1\)/))

    const edges = useGraphStore.getState().edges
    expect(edges.some((e) => e.source === 'D1' && e.target === 'T1')).toBe(true)
  })

  describe('variant testHandle (section Graphe de /)', () => {
    const BAR = 'test-node-START-choice-0'
    const choiceInStore = () =>
      (useGraphStore.getState().nodes.find((n) => n.id === 'START')!.data.choices as Array<Record<string, unknown>>)[0]
    const savedChoice = () =>
      (
        buildSavePayload(useGraphStore.getState()).document as {
          nodes: Array<{ choices: Array<Record<string, unknown>> }>
        }
      ).nodes[0].choices[0]

    function open(testFailureNode: string) {
      const document = {
        schemaVersion: '1.1.0',
        nodes: [
          {
            id: 'START',
            line: 's',
            choices: [{ choiceId: 'c0', text: 'T', test: 'Force:12', testSuccessNode: 'a', testFailureNode }],
          },
          { id: 'a', line: 'Arrivée A' },
          { id: 'b', line: 'Arrivée B' },
        ],
      }
      const layout = { nodes: {} }
      useGraphStore.setState({ ...documentToGraph(document, layout), document, layout, undoStack: [], redoStack: [] })
      render(
        <ConnectionTargetSelect
          variant="testHandle"
          testSourceNodeId={BAR}
          handle="failure"
          label="Échec"
          value={testFailureNode}
          data-testid="cts-test"
        />
      )
    }

    it('choisir une cible écrit l’issue de la réponse, enregistrée', async () => {
      const user = userEvent.setup()
      open('a')
      await user.click(screen.getByTestId('cts-test').querySelector('div') as HTMLElement)
      await user.click(await screen.findByText(/Arrivée B \(b\)/))
      expect(savedChoice()).toMatchObject({ testFailureNode: 'b', testSuccessNode: 'a' })
    })

    it.each(['END', 'disparue', 'a'])('effacer une issue à « %s » la vide, en une étape d’annulation', async (target) => {
      const user = userEvent.setup()
      open(target)
      expect(savedChoice().testFailureNode).toBe(target)
      await user.click(screen.getByText('×'))
      expect(choiceInStore().testFailureNode).toBe('')
      expect(savedChoice()).not.toHaveProperty('testFailureNode')
      expect(savedChoice().testSuccessNode).toBe('a')
      const { edges, undoStack } = useGraphStore.getState()
      expect(edges.filter((e) => e.source === BAR).map((e) => e.sourceHandle)).toEqual(['success'])
      expect(undoStack).toHaveLength(1)
      useGraphStore.getState().undo()
      expect(savedChoice().testFailureNode).toBe(target)
    })
  })
})
