/**
 * Supprimer une réplique sans question (story 20.18 lot C) : une étape d'undo, toast de 6 s
 * « Annuler CTRL+Z » qui ne défait que si la suppression est encore au sommet de la pile.
 */
import { act } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toastManager, UNDO_TOAST_MS } from '../store/toastStore'
import { useGraphStore } from '../store/graphStore'
import { graphUndoRedoShortcuts } from './useGraphToolbar'
import { nodeRemovalMessage, removeNodesWithUndoToast, showUndoToast } from './useNodeRemovalToast'

vi.mock('../api/graph', () => ({
  generateNode: vi.fn(),
  validateGraph: vi.fn(),
}))

function dialogue(id: string) {
  return { id, type: 'dialogueNode', position: { x: 0, y: 0 }, data: { id, speaker: 'PNJ', line: id, choices: [] } }
}

const ids = () => useGraphStore.getState().nodes.map((n) => n.id)
const lastToast = () => toastManager.getToasts().at(-1)
const undoAction = () => lastToast()!.actions![0].action()

describe('removeNodesWithUndoToast', () => {
  beforeEach(() => {
    toastManager.clear()
    useGraphStore.getState().resetGraph()
    for (const id of ['a', 'b', 'c']) useGraphStore.getState().addNode(dialogue(id))
    useGraphStore.getState().clearUndoHistory()
  })

  it('une réplique : une étape d’undo, toast « Réplique supprimée · Annuler CTRL+Z » de 6 s avec décompte', () => {
    act(() => {
      removeNodesWithUndoToast(['b'])
    })
    expect(ids()).toEqual(['a', 'c'])
    expect(useGraphStore.getState().undoStack).toHaveLength(1)
    expect(lastToast()).toMatchObject({ message: 'Réplique supprimée', duration: UNDO_TOAST_MS, countdown: true })
    expect(UNDO_TOAST_MS).toBe(6000)
    expect(lastToast()!.actions![0]).toMatchObject({ label: 'Annuler', hint: 'CTRL+Z' })

    act(() => undoAction())
    expect(ids()).toEqual(['a', 'b', 'c'])
  })

  it('sélection multiple : une seule étape, « 2 répliques supprimées »', () => {
    act(() => {
      removeNodesWithUndoToast(['a', 'c'])
    })
    expect(ids()).toEqual(['b'])
    expect(useGraphStore.getState().undoStack).toHaveLength(1)
    expect(lastToast()?.message).toBe('2 répliques supprimées')
    act(() => undoAction())
    expect(ids()).toEqual(['a', 'b', 'c'])
  })

  it('« Annuler » après un autre geste empilé : n’agit pas', () => {
    act(() => {
      removeNodesWithUndoToast(['b'])
    })
    const action = lastToast()!.actions![0].action
    act(() => useGraphStore.getState().updateNode('a', { data: { ...dialogue('a').data, line: 'Autre geste' } }))
    expect(useGraphStore.getState().undoStack).toHaveLength(2)
    act(() => action())
    expect(ids()).toEqual(['a', 'c'])
    expect(useGraphStore.getState().nodes[0].data.line).toBe('Autre geste')
  })

  it('CTRL+Z sur le geste du toast : le toast part ; sur un geste plus récent : il reste, encore valable', () => {
    const ctrlZ = () =>
      act(() => graphUndoRedoShortcuts(false).find((s) => s.key === 'ctrl+z')!.handler(new KeyboardEvent('keydown')))
    act(() => {
      removeNodesWithUndoToast(['b'])
    })
    act(() => useGraphStore.getState().updateNode('a', { data: { ...dialogue('a').data, line: 'Autre geste' } }))
    ctrlZ()
    expect(ids()).toEqual(['a', 'c'])
    expect(lastToast()?.message).toBe('Réplique supprimée')
    ctrlZ()
    expect(ids()).toEqual(['a', 'b', 'c'])
    expect(toastManager.getToasts()).toEqual([])
  })

  it('« Annuler » après un CTRL+Z déjà fait : ne défait pas une étape de plus', () => {
    act(() => useGraphStore.getState().updateNode('a', { data: { ...dialogue('a').data, line: 'Avant' } }))
    act(() => {
      removeNodesWithUndoToast(['b'])
    })
    const action = lastToast()!.actions![0].action
    act(() => useGraphStore.getState().undo())
    expect(ids()).toEqual(['a', 'b', 'c'])
    act(() => action())
    expect(useGraphStore.getState().nodes[0].data.line).toBe('Avant')
  })

  it('un seul toast d’annulation à la fois : le suivant remplace le précédent', () => {
    act(() => {
      removeNodesWithUndoToast(['a'])
    })
    act(() => {
      removeNodesWithUndoToast(['b'])
    })
    expect(toastManager.getToasts()).toHaveLength(1)
    act(() => {
      showUndoToast('Réponse supprimée')
    })
    expect(toastManager.getToasts().map((t) => t.message)).toEqual(['Réponse supprimée'])
  })

  it('rien à supprimer : ni étape ni toast', () => {
    act(() => {
      removeNodesWithUndoToast([])
    })
    expect(useGraphStore.getState().undoStack).toHaveLength(0)
    expect(toastManager.getToasts()).toHaveLength(0)
  })
})

describe('nodeRemovalMessage', () => {
  const types = new Map<string, string | undefined>([
    ['a', 'dialogueNode'],
    ['b', 'dialogueNode'],
    ['test-node-a-choice-0', 'testNode'],
  ])

  it('répliques au singulier et au pluriel', () => {
    expect(nodeRemovalMessage(['a'], types)).toBe('Réplique supprimée')
    expect(nodeRemovalMessage(['a', 'b'], types)).toBe('2 répliques supprimées')
  })

  it('une barre de test seule n’est pas une réplique', () => {
    expect(nodeRemovalMessage(['test-node-a-choice-0'], types)).toBe('Test supprimé')
    expect(nodeRemovalMessage(['a', 'test-node-a-choice-0'], types)).toBe('Réplique supprimée')
  })
})
