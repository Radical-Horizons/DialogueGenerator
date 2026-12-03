/**
 * Story 18.4 : coût en clones d'une minute de frappe. Un snapshot par rafale (fenêtre d'1 s),
 * pas un par frappe : la pile structurelle n'est pas vidée.
 * Horloge factice : aucune assertion de durée (poste chargé).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import type { Node } from 'reactflow'
import { useGraphStore } from '../store/graphStore'

vi.mock('../api/graph', () => ({
  loadGraph: vi.fn().mockResolvedValue({ nodes: [], edges: [], metadata: { title: 'T', filename: 't.json' } }),
}))

const N1: Node = {
  id: 'n1',
  type: 'dialogueNode',
  position: { x: 0, y: 0 },
  data: { id: 'n1', title: '', speaker: 'PNJ', line: '', choices: [] },
}

const MINUTE_MS = 60_000
const KEYSTROKE_MS = 200 // 5 caractères par seconde
const TYPING_STRETCH_MS = 10_000
const PAUSE_MS = 1_500

let now = 0
const originalPush = useGraphStore.getState()._pushUndoSnapshot

describe('graphStore - coût en clones d\'une minute de frappe (story 18.4)', () => {
  beforeEach(() => {
    now = 1_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({
      nodes: [structuredClone(N1)],
      edges: [],
      undoStack: [],
      redoStack: [],
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    useGraphStore.setState({ _pushUndoSnapshot: originalPush })
  })

  it('un snapshot par rafale : 6 pour une minute, la pile structurelle reste', () => {
    // Un geste structurel antérieur, qui doit survivre à la minute de frappe.
    useGraphStore.getState()._pushUndoSnapshot()
    const structural = useGraphStore.getState().undoStack[0]

    let pushes = 0
    const push = useGraphStore.getState()._pushUndoSnapshot
    useGraphStore.setState({
      _pushUndoSnapshot: () => {
        pushes += 1
        push()
      },
    })

    const start = now
    let text = ''
    let stretchStart = now
    let keystrokes = 0
    while (now - start < MINUTE_MS) {
      text += 'a'
      const node = useGraphStore.getState().nodes[0]
      useGraphStore.getState().updateNode('n1', { data: { ...node.data, line: text } })
      keystrokes += 1
      now += KEYSTROKE_MS
      if (now - stretchStart >= TYPING_STRETCH_MS) {
        now += PAUSE_MS
        stretchStart = now
      }
    }

    // 60 s / (10 s + 1,5 s) : 5 pauses franchies, donc 6 rafales.
    expect(keystrokes).toBe(263)
    expect(pushes).toBe(6)
    const { undoStack } = useGraphStore.getState()
    expect(undoStack).toHaveLength(7)
    expect(undoStack[0]).toBe(structural)
  })
})
