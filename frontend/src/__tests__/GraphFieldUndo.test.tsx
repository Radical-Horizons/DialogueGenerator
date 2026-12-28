/**
 * Story 18.4 : CTRL+Z / CTRL+Y dans un champ du graphe passent par l'undo du store, jamais par
 * l'undo natif du DOM ; l'opération est annoncée par la zone d'annonce unique (`Announcer`).
 * Store réel ; les raccourcis sont enregistrés comme dans `useGraphToolbar`.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { render, act, screen, fireEvent } from '@testing-library/react'
import type { ReactNode } from 'react'
import type { Node } from 'reactflow'
import { DialogueChoiceField } from '../components/scene/DialogueChoiceField'
import { DialogueLineField } from '../components/scene/DialogueLineField'
import { DialogueSpeakerField } from '../components/scene/DialogueSpeakerField'
import { DialogueTitleField } from '../components/scene/DialogueTitleField'
import { Announcer } from '../components/shared/Announcer'
import { GraphHistoryAnnouncer } from '../components/graph/GraphHistoryAnnouncer'
import { useGraphStore } from '../store/graphStore'
import { openScene } from '../testFixtures/openScene'
import { useAnnouncerStore } from '../store/announcerStore'
import { useAuthStore } from '../store/authStore'
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts'
import { graphUndoRedoShortcuts } from '../hooks/useGraphToolbar'

/** Les raccourcis réels de `useGraphToolbar`. */
function UndoShortcuts({ children, loading = false }: { children: ReactNode; loading?: boolean }) {
  useKeyboardShortcuts(graphUndoRedoShortcuts(loading))
  return (
    <>
      {children}
      <GraphHistoryAnnouncer />
      <Announcer />
    </>
  )
}

function dialogueNode(id: string, line: string): Node {
  return {
    id,
    type: 'dialogueNode',
    position: { x: 0, y: 0 },
    data: { id, title: '', speaker: 'PNJ', line, choices: [{ text: 'Oui' }], nextNode: '' },
  }
}

const announcement = () => screen.getByTestId('announcer').lastElementChild?.textContent
/** `fireEvent` rend `false` quand l'action par défaut (l'undo natif) a été empêchée. */
const ctrl = (el: HTMLElement, key: string, shiftKey = false) =>
  fireEvent.keyDown(el, { key, ctrlKey: true, shiftKey })

beforeEach(() => {
  useAnnouncerStore.setState({ announcements: [] })
  useGraphStore.getState().resetGraph()
  openScene({
    nodes: [dialogueNode('START', 'Bonjour')],
    edges: [],
    selectedNodeId: 'START',
    undoStack: [],
    redoStack: [],
    historyAnnouncement: null,
  })
  useAuthStore.setState({ user: { id: '1', username: 'admin', role: 'admin' } as never })
})

const speakerOf = (nodeId: string) =>
  useGraphStore.getState().nodes.find((n) => n.id === nodeId)?.data.speaker

describe('champs de la scène : réplique, réponse, locuteur et titre', () => {
  const renderFields = () =>
    render(
      <UndoShortcuts>
        <DialogueSpeakerField nodeId="START" readOnly={false} placeholder="PNJ" />
        <DialogueTitleField nodeId="START" readOnly={false} />
        <DialogueLineField nodeId="START" readOnly={false} />
        <DialogueChoiceField nodeId="START" choiceKey="__idx_0" readOnly={false} variant="card" label="Réponse 01" />
      </UndoShortcuts>,
    )
  const openField = (prefix: string) => {
    fireEvent.click(screen.getByTestId(`${prefix}-read`))
    return screen.getByTestId(`${prefix}-field`).querySelector('input, textarea') as HTMLInputElement
  }

  it('annule la rafale entière ; la frappe suivante part du texte restauré', () => {
    renderFields()
    const field = openField('dialogue-speaker')

    fireEvent.change(field, { target: { value: 'PNJ toi' } })
    fireEvent.change(field, { target: { value: 'PNJ toi et moi' } })
    expect(speakerOf('START')).toBe('PNJ toi et moi')

    expect(ctrl(field, 'z')).toBe(false)
    expect(speakerOf('START')).toBe('PNJ')
    expect(field.value).toBe('PNJ')
    expect(announcement()).toBe('Annulé : locuteur — « PNJ »')

    expect(ctrl(field, 'y')).toBe(false)
    expect(field.value).toBe('PNJ toi et moi')
    expect(announcement()).toBe('Rétabli : locuteur — « PNJ toi et moi »')

    act(() => useGraphStore.getState().undo())
    fireEvent.change(field, { target: { value: `${field.value} !` } })
    expect(speakerOf('START')).toBe('PNJ !')
  })

  it('le champ qui a le focus garde son curseur en fin de zone restaurée', () => {
    renderFields()
    const field = openField('dialogue-speaker')
    fireEvent.change(field, { target: { value: 'P toi NJ' } })

    ctrl(field, 'z')

    expect(field.value).toBe('PNJ')
    expect(document.activeElement).toBe(field)
    expect(field.selectionStart).toBe(1)
  })

  it.each([
    ['dialogue-title', 'Ouverture', 'Annulé : titre — vidé'],
    ['dialogue-speaker', 'Grish', 'Annulé : locuteur — « PNJ »'],
    ['dialogue-line', 'Bonjour toi', 'Annulé : réplique de PNJ — « Bonjour »'],
    ['dialogue-choice', 'Oui, bien sûr', 'Annulé : réponse 1 — « Oui »'],
  ])('%s : CTRL+Z annule le store, pas le DOM seul', (prefix, typed, message) => {
    renderFields()
    const field = openField(prefix)
    const before = field.value
    const { data } = useGraphStore.getState().nodes[0]

    fireEvent.change(field, { target: { value: typed } })
    expect(useGraphStore.getState().nodes[0].data).not.toEqual(data)
    expect(ctrl(field, 'z')).toBe(false)

    expect(field.value).toBe(before)
    expect(useGraphStore.getState().nodes[0].data).toEqual(data)
    expect(announcement()).toBe(message)
  })
})

describe('undo structurel', () => {
  it('annonce « Annulé » sans texte', () => {
    render(<UndoShortcuts>{null}</UndoShortcuts>)
    act(() => {
      useGraphStore.getState()._pushUndoSnapshot()
      useGraphStore.setState((s) => ({ nodes: [...s.nodes, dialogueNode('N2', 'Nouveau')] }))
      useGraphStore.getState().undo()
    })
    expect(announcement()).toBe('Annulé')
  })
})
