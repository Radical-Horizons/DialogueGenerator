/**
 * Story 18.5a : champ d'écriture de la réplique, hors graphe. Store réel ; les raccourcis
 * d'undo sont ceux de `useGraphToolbar`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import type { Node } from 'reactflow'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'
import { useKeyboardShortcuts, type KeyboardShortcut } from '../../hooks/useKeyboardShortcuts'
import { graphUndoRedoShortcuts } from '../../hooks/useGraphToolbar'
import {
  DialogueLineField,
  DIALOGUE_LINE_FIELD_PLACEHOLDER,
  DIALOGUE_LINE_READ_PLACEHOLDER,
  DIALOGUE_LINE_EMPTY_READONLY,
} from './DialogueLineField'
import { caretAfterRestore } from '../../utils/restoredCaret'
import { IN_SITU_FIELD_HINT, InSituTextField } from './InSituTextField'
import { OptionsNav } from './slot/OptionsBar'
import { useEditJournalStore } from '../../store/editJournalStore'
import { useWriteSlotStore } from '../../store/writeSlotStore'
import { generatedKey, type ReplyOption } from '../../store/writeSlot/model'

vi.mock('../../api/editJournal', () => ({
  getEditJournal: vi.fn().mockResolvedValue({ journal: { entries: {} }, revision: 1 }),
  putEditJournal: vi.fn().mockResolvedValue({ revision: 2 }),
  putEditJournalKeepalive: vi.fn().mockResolvedValue(null),
}))

const LINE = '*Il se lève.*\n\n« Oui. »'

function dialogueNode(line: string, id = 'N1'): Node {
  return {
    id,
    type: 'dialogueNode',
    position: { x: 0, y: 0 },
    data: {
      id,
      title: 'Ouverture',
      speaker: 'PNJ',
      line,
      choices: [{ text: 'Oui', targetNode: 'N2' }],
      nextNode: '',
    },
  }
}

function Shortcuts({ extra = [], children }: { extra?: KeyboardShortcut[]; children: ReactNode }) {
  useKeyboardShortcuts([...graphUndoRedoShortcuts(false), ...extra])
  return <>{children}</>
}

function renderField(
  props: Partial<Parameters<typeof DialogueLineField>[0]> = {},
  extra: KeyboardShortcut[] = [],
) {
  const tree = (next: typeof props) => (
    <Shortcuts extra={extra}>
      <DialogueLineField nodeId="N1" readOnly={false} {...next} />
    </Shortcuts>
  )
  const result = render(tree(props))
  return { ...result, rerenderField: (next: typeof props) => result.rerender(tree(next)) }
}

const lineInStore = () => useGraphStore.getState().nodes.find((n) => n.id === 'N1')?.data.line
const field = () => screen.getByRole('textbox', { name: 'Texte de la réplique' }) as HTMLTextAreaElement

/** Replie la sélection native dans un passage rendu, comme le fait le navigateur au clic. */
function clickInSegment(kind: 'narration' | 'speech', offset: number) {
  const segment = document.querySelector<HTMLElement>(`[data-segment="${kind}"]`)!
  const range = document.createRange()
  range.setStart(segment.firstChild!, offset)
  range.collapse(true)
  const selection = window.getSelection()!
  selection.removeAllRanges()
  selection.addRange(range)
  fireEvent.click(segment)
}

beforeEach(() => {
  useGraphStore.getState().resetGraph()
  useGraphStore.setState({
    nodes: [dialogueNode(LINE)],
    edges: [],
    selectedNodeId: 'N1',
    undoStack: [],
    redoStack: [],
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  window.getSelection()?.removeAllRanges()
})

describe('DialogueLineField — projection du clic', () => {
  it('un clic dans la parole monte le champ, toute la réplique brute, curseur au point cliqué', () => {
    renderField()
    clickInSegment('speech', '« Ou'.length)
    const textarea = field()
    expect(textarea).toHaveFocus()
    expect(textarea.value).toBe(LINE)
    expect(textarea.selectionStart).toBe(LINE.indexOf('Oui') + 2)
    expect(textarea.selectionEnd).toBe(LINE.indexOf('Oui') + 2)
  })

  it('un clic dans une didascalie pose le curseur après les caractères cliqués, `*` compris', () => {
    renderField()
    clickInSegment('narration', 'Il'.length)
    expect(field().selectionStart).toBe(3)
  })

  it('lentille Technique (`cardTech`, lecture `plain`) : passages en ligne, positions gardées, curseur au point cliqué', () => {
    renderField({ variant: 'cardTech' })
    const read = screen.getByTestId('dialogue-line-read')
    expect(read.textContent).toBe('Il se lève. « Oui. »')
    expect(
      Array.from(read.querySelectorAll<HTMLElement>('[data-segment]')).map((el) => [
        el.dataset.segment,
        Number(el.dataset.textStart),
        el.style.display,
      ]),
    ).toEqual([
      ['narration', 1, ''],
      ['speech', LINE.indexOf('«'), ''],
    ])
    clickInSegment('speech', '« Ou'.length)
    expect(field().value).toBe(LINE)
    expect(field().selectionStart).toBe(LINE.indexOf('Oui') + 2)
  })

  it('un clic hors passage pose le curseur en fin de réplique', () => {
    renderField()
    window.getSelection()!.removeAllRanges()
    fireEvent.click(screen.getByTestId('dialogue-line-read'))
    expect(field().selectionStart).toBe(LINE.length)
  })

  it('une sélection glissée en lecture devient la même plage dans le champ, dans les deux sens', () => {
    renderField()
    const textOf = (kind: string) => document.querySelector(`[data-segment="${kind}"]`)!.firstChild!
    const expected = [1, LINE.indexOf('«') + 3]

    window.getSelection()!.setBaseAndExtent(textOf('narration'), 0, textOf('speech'), 3)
    fireEvent.click(screen.getByTestId('dialogue-line-read'))
    expect([field().selectionStart, field().selectionEnd]).toEqual(expected)

    // La lecture est remontée après ÉCHAP : ses nœuds texte sont neufs.
    fireEvent.keyDown(field(), { key: 'Escape' })
    window.getSelection()!.setBaseAndExtent(textOf('speech'), 3, textOf('narration'), 0)
    fireEvent.click(screen.getByTestId('dialogue-line-read'))
    expect([field().selectionStart, field().selectionEnd]).toEqual(expected)
  })

  it('Maj+clic ne monte pas le champ', () => {
    renderField()
    fireEvent.click(document.querySelector('[data-segment="speech"]')!, { shiftKey: true })
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })
})

describe('DialogueLineField — écriture', () => {
  // Story 18.11 : le lore (« Uresaïr », « Valkazer ») ne se souligne pas en rouge.
  it('sans correction orthographique du navigateur', () => {
    renderField()
    fireEvent.click(screen.getByTestId('dialogue-line-read'))
    expect(field()).toHaveAttribute('spellcheck', 'false')
  })

  it("n'écrit rien sans frappe", () => {
    const spy = vi.spyOn(useGraphStore.getState(), 'updateNode')
    useGraphStore.setState({ updateNode: spy })
    renderField()
    clickInSegment('speech', 1)
    fireEvent.keyDown(field(), { key: 'Escape' })
    expect(spy).not.toHaveBeenCalled()
    expect(screen.getByTestId('dialogue-line-read')).toHaveTextContent('Il se lève.')
  })

  it('une frappe = un updateNode synchrone, seule la réplique change', () => {
    const before = useGraphStore.getState().nodes[0].data
    const spy = vi.spyOn(useGraphStore.getState(), 'updateNode')
    useGraphStore.setState({ updateNode: spy })
    renderField()
    clickInSegment('speech', 0)
    fireEvent.change(field(), { target: { value: `${LINE} Bien.` } })
    expect(spy).toHaveBeenCalledTimes(1)
    const [id, updates] = spy.mock.calls[0]
    expect(id).toBe('N1')
    expect(Object.keys(updates)).toEqual(['data'])
    expect(updates.data).toEqual({ ...before, line: `${LINE} Bien.` })
    expect(lineInStore()).toBe(`${LINE} Bien.`)
    expect(useGraphStore.getState().nodes[0].data.choices[0].targetNode).toBe('N2')
  })

  it('le curseur survit au re-render de la frappe', () => {
    const { rerenderField } = renderField()
    clickInSegment('speech', 0)
    const textarea = field()
    fireEvent.change(textarea, { target: { value: 'Ah. Oui.' } })
    textarea.setSelectionRange(3, 3)
    rerenderField({ label: 'Réplique de Grish' })
    expect(screen.getByRole('textbox', { name: 'Réplique de Grish' })).toBe(textarea)
    expect(lineInStore()).toBe('Ah. Oui.')
    expect(textarea.value).toBe('Ah. Oui.')
    expect(textarea.selectionStart).toBe(3)
  })

  it('colle du texte plat, retours chariot ramenés à LF', () => {
    renderField()
    clickInSegment('speech', 0)
    const textarea = field()
    textarea.setSelectionRange(LINE.length, LINE.length)
    fireEvent.paste(textarea, {
      clipboardData: {
        getData: (type: string) => (type === 'text/plain' ? ' Bien.\r\nSoit.' : '<b>Bien.</b>'),
      },
    })
    expect(lineInStore()).toBe(`${LINE} Bien.\nSoit.`)
    expect(textarea.value).toBe(`${LINE} Bien.\nSoit.`)
  })
})

describe('DialogueLineField — clavier', () => {
  it('ÉCHAP garde le texte, rend le focus à la réplique rendue, ne remonte pas à `window`', () => {
    const onEscape = vi.fn()
    const onWindow = vi.fn()
    window.addEventListener('keydown', onWindow)
    renderField({}, [{ key: 'escape', handler: onEscape, description: 'test' }])
    clickInSegment('speech', 0)
    fireEvent.change(field(), { target: { value: 'Non.' } })
    fireEvent.keyDown(field(), { key: 'Escape' })
    window.removeEventListener('keydown', onWindow)

    expect(lineInStore()).toBe('Non.')
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    const read = screen.getByTestId('dialogue-line-read')
    expect(read).toHaveFocus()
    expect(screen.getByTestId('dialogue-line-field')).toContainElement(read)
    expect(onEscape).not.toHaveBeenCalled()
    expect(onWindow).not.toHaveBeenCalled()

    fireEvent.keyDown(read, { key: 'Enter' })
    expect(field()).toHaveFocus()
  })

  it('Backspace et Suppr ne déclenchent jamais la suppression du nœud', () => {
    const onDelete = vi.fn()
    renderField({}, [
      { key: 'delete', handler: onDelete, description: 'supprimer' },
      { key: 'backspace', handler: onDelete, description: 'supprimer' },
    ])
    clickInSegment('speech', 0)
    fireEvent.keyDown(field(), { key: 'Delete' })
    fireEvent.keyDown(field(), { key: 'Backspace' })
    expect(onDelete).not.toHaveBeenCalled()
    expect(useGraphStore.getState().nodes).toHaveLength(1)
  })

  it("CTRL+Z / CTRL+Y passent par l'undo du store et le champ montre le texte restauré", () => {
    const typed = '*Il se lève.*\n\n« Oui bien. »'
    const restoredCaret = caretAfterRestore(typed, LINE)
    expect(restoredCaret).not.toBe(LINE.length)
    renderField()
    clickInSegment('speech', 0)
    fireEvent.change(field(), { target: { value: typed } })

    const undoPrevented = !fireEvent.keyDown(field(), { key: 'z', ctrlKey: true })
    expect(undoPrevented).toBe(true)
    expect(lineInStore()).toBe(LINE)
    expect(field().value).toBe(LINE)
    expect(field().selectionStart).toBe(restoredCaret)

    fireEvent.keyDown(field(), { key: 'y', ctrlKey: true })
    expect(lineInStore()).toBe(typed)
    expect(field().value).toBe(typed)
  })

  it.each(['Enter', 'F2', ' '])('« %s » sur la réplique rendue ouvre le champ, curseur en fin (ESPACE : story 18.9)', (key) => {
    renderField()
    fireEvent.keyDown(screen.getByRole('button', { name: /Entrée pour écrire/ }), { key })
    expect(field()).toHaveFocus()
    expect(field().selectionStart).toBe(LINE.length)
  })

  it.each([' ', 'Enter'])('« %s » tenue sur la réplique rendue : le champ s’ouvre une fois, la répétition n’écrit rien (story 18.9)', (key) => {
    renderField()
    const read = screen.getByRole('button', { name: /Entrée pour écrire/ })
    expect(fireEvent.keyDown(read, { key, repeat: true })).toBe(false)
    expect(screen.queryByRole('textbox', { name: 'Texte de la réplique' })).toBeNull()
    fireEvent.keyDown(read, { key })
    expect(field()).toHaveFocus()
    expect(lineInStore()).toBe(LINE)
  })
})

describe('DialogueLineField — états', () => {
  // Fermé au `mousedown`, le champ perd ses lignes d'aide : le bouton visé dessous remonte et le
  // `click` tombe à côté (« + Réponse », « SUITE → »).
  it('focus perdu par un appui : le champ ne se ferme qu’une fois le clic relâché et traité', () => {
    vi.useFakeTimers()
    try {
      renderField()
      clickInSegment('speech', 0)
      fireEvent.pointerDown(document.body)
      act(() => field().blur())
      act(() => void vi.runAllTimers())
      expect(field()).toBeInTheDocument()
      fireEvent.pointerUp(document.body)
      expect(field()).toBeInTheDocument()
      act(() => void vi.runAllTimers())
      expect(screen.queryByRole('textbox')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  // Au doigt, le focus part au `mousedown` de compatibilité, après le `pointerup`.
  it('focus perdu par un toucher : même attente jusqu’au `mouseup`, juste avant le clic', () => {
    vi.useFakeTimers()
    try {
      renderField()
      clickInSegment('speech', 0)
      fireEvent.pointerDown(document.body)
      fireEvent.pointerUp(document.body)
      act(() => void vi.runAllTimers())
      fireEvent.mouseDown(document.body)
      act(() => field().blur())
      act(() => void vi.runAllTimers())
      expect(field()).toBeInTheDocument()
      fireEvent.mouseUp(document.body)
      expect(field()).toBeInTheDocument()
      act(() => void vi.runAllTimers())
      expect(screen.queryByRole('textbox')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('réplique vide : placeholder cliquable en lecture, placeholder du champ en écriture', () => {
    useGraphStore.setState({ nodes: [dialogueNode('')] })
    renderField()
    fireEvent.click(screen.getByText('Écrire la réplique…'))
    expect(field()).toHaveAttribute('placeholder', DIALOGUE_LINE_FIELD_PLACEHOLDER)
    expect(field().value).toBe('')
  })

  it('réplique faite d’espaces : même placeholder cliquable', () => {
    useGraphStore.setState({ nodes: [dialogueNode('  ')] })
    renderField()
    fireEvent.click(screen.getByText(DIALOGUE_LINE_READ_PLACEHOLDER))
    expect(field().value).toBe('  ')
  })

  it('réplique vide en lecture seule : « Réplique vide », sans champ', () => {
    useGraphStore.setState({ nodes: [dialogueNode('')] })
    renderField({ readOnly: true })
    fireEvent.click(screen.getByText(DIALOGUE_LINE_EMPTY_READONLY))
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.queryByText(DIALOGUE_LINE_READ_PLACEHOLDER)).not.toBeInTheDocument()
  })

  it('passer en lecture seule pendant l’écriture ferme le champ, et il reste fermé ensuite', () => {
    const onEditingChange = vi.fn()
    const { rerenderField } = renderField({ onEditingChange })
    clickInSegment('speech', 0)
    expect(onEditingChange).toHaveBeenLastCalledWith(true)
    rerenderField({ onEditingChange, readOnly: true })
    rerenderField({ onEditingChange, readOnly: false })
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(onEditingChange).toHaveBeenLastCalledWith(false)
  })

  it('changer de nœud ferme le champ : aucune frappe ne part vers l’autre nœud', () => {
    useGraphStore.setState({ nodes: [dialogueNode(LINE), dialogueNode('Autre réplique.', 'N2')] })
    const { rerenderField } = renderField()
    clickInSegment('speech', 0)
    rerenderField({ nodeId: 'N2' })
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.getByTestId('dialogue-line-read')).toHaveTextContent('Autre réplique.')
  })

  it('lecture seule : texte rendu, aucun champ, clic sans effet', () => {
    renderField({ readOnly: true })
    const read = screen.getByTestId('dialogue-line-read')
    expect(read).toHaveTextContent('« Oui. »')
    expect(read.style.cursor).toBe('default')
    expect(read).not.toHaveAttribute('tabindex')
    clickInSegment('speech', 1)
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('rôle, nom accessibles et mention liée ; aucune infobulle ; classes React Flow', () => {
    renderField({ label: 'Réplique de Grish' })
    clickInSegment('speech', 0)
    const textarea = screen.getByRole('textbox', { name: 'Réplique de Grish' })
    expect(textarea).toHaveAccessibleDescription(IN_SITU_FIELD_HINT)
    expect(textarea).toHaveAttribute('data-store-undo')
    expect(textarea).toHaveClass('nodrag', 'nopan', 'nowheel')
    expect(document.querySelector('[title]')).toBeNull()
  })

  it('signale à l’hôte l’entrée et la sortie du champ', () => {
    const onEditingChange = vi.fn()
    renderField({ onEditingChange })
    expect(onEditingChange).not.toHaveBeenCalled()
    clickInSegment('speech', 0)
    expect(onEditingChange).toHaveBeenLastCalledWith(true)
    act(() => field().blur())
    expect(onEditingChange).toHaveBeenLastCalledWith(false)
    expect(onEditingChange).toHaveBeenCalledTimes(2)
  })

  it('double-clic et clic droit restent dans le champ', () => {
    const onDoubleClick = vi.fn()
    const onContextMenu = vi.fn()
    render(
      <div onDoubleClick={onDoubleClick} onContextMenu={onContextMenu}>
        <DialogueLineField nodeId="N1" readOnly={false} />
      </div>,
    )
    clickInSegment('speech', 0)
    fireEvent.doubleClick(field())
    const contextMenuNotPrevented = fireEvent.contextMenu(field())
    expect(onDoubleClick).not.toHaveBeenCalled()
    expect(onContextMenu).not.toHaveBeenCalled()
    expect(contextMenuNotPrevented).toBe(true)
  })
})

describe('DialogueLineField — retouche au journal (story 20.17)', () => {
  const SCENE = 'forge'
  const option = (line: string): ReplyOption => ({
    title: '',
    line,
    choices: [],
    instructions: '',
    costUsd: 0,
    durationMs: 0,
    callId: null,
    received: { line, choices: {} },
  })
  const texts = () =>
    (useEditJournalStore.getState().entries.N1?.versions ?? []).map((version) => `${version.kind}:${version.text}`)

  function Options() {
    const reply = useWriteSlotStore((state) => state.replies[generatedKey(SCENE, 'N1')])
    return reply ? <OptionsNav nodeId="N1" reply={reply} variant="script" /> : null
  }

  beforeEach(() => {
    useGraphStore.setState({ documentId: SCENE, nodes: [dialogueNode('Option une.')] })
    useEditJournalStore.setState({
      dialogueId: SCENE,
      status: 'ready',
      canWrite: true,
      entries: {
        N1: {
          versions: [
            { id: 'v1', at: '2026-12-18T10:00:00Z', by: 'llm', kind: 'generee', text: 'Option une.', optionRank: 1, optionCount: 2 },
          ],
        },
      },
    })
    useWriteSlotStore.setState({
      replies: {
        [generatedKey(SCENE, 'N1')]: {
          dialogueId: SCENE,
          nodeId: 'N1',
          source: { kind: 'opening', speaker: 'PNJ' },
          options: [option('Option une.'), option('Option deux.')],
          shown: 0,
          folded: false,
        },
      },
    })
  })

  afterEach(() => {
    useEditJournalStore.getState().reset()
    useWriteSlotStore.getState().reset()
  })

  it('retoucher puis cliquer « Option suivante » : la retouche reste dans les versions', async () => {
    const user = userEvent.setup()
    render(
      <>
        <DialogueLineField nodeId="N1" readOnly={false} />
        <Options />
      </>
    )
    await user.click(screen.getByTestId('dialogue-line-read'))
    fireEvent.change(field(), { target: { value: 'Ma retouche.' } })
    await user.click(screen.getByRole('button', { name: 'Option suivante' }))
    expect(lineInStore()).toBe('Option deux.')
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull())
    expect(texts()).toEqual(['generee:Option une.', 'retouchee:Ma retouche.', 'regeneree:Option deux.'])
  })

  it('focus rendu au champ avant son repli : ce qui suit est une nouvelle retouche', () => {
    vi.useFakeTimers()
    try {
      renderField()
      fireEvent.click(screen.getByTestId('dialogue-line-read'))
      fireEvent.change(field(), { target: { value: 'Une.' } })
      fireEvent.pointerDown(document.body)
      act(() => field().blur())
      act(() => field().focus())
      fireEvent.pointerUp(document.body)
      act(() => void vi.runAllTimers())
      fireEvent.change(field(), { target: { value: 'Une, deux.' } })
      fireEvent.keyDown(field(), { key: 'Escape' })
      expect(texts().slice(1)).toEqual(['retouchee:Une.', 'retouchee:Une, deux.'])
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('DialogueLineField — hôtes de la scène (story 18.5b)', () => {
  it('garde de l’hôte lue au clic : refus = aucun champ, accord = champ', () => {
    let allowed = false
    renderField({ canStartEditing: () => allowed })
    clickInSegment('speech', 0)
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    allowed = true
    clickInSegment('speech', 0)
    expect(field()).toHaveFocus()
  })

  // Story 18.11 : une demande d'édition pendant une multi-sélection est consommée sans rien ouvrir.
  it('demande d’édition refusée par la garde de l’hôte : consommée, aucun champ monté, focus inchangé', () => {
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    outside.focus()
    const mounted: string[] = []
    const collect = (records: MutationRecord[]) => {
      for (const record of records) {
        record.addedNodes.forEach((node) => {
          if (node instanceof HTMLElement && (node.matches('textarea') || node.querySelector('textarea'))) {
            mounted.push('textarea')
          }
        })
      }
    }
    const observer = new MutationObserver(collect)
    observer.observe(document.body, { childList: true, subtree: true })
    const onEditRequestServed = vi.fn()
    const onEditingChange = vi.fn()
    try {
      render(
        <InSituTextField
          value="Oui."
          onCommit={vi.fn()}
          targetKey="N1"
          readOnly={false}
          label="Réplique"
          variant="card"
          testIdPrefix="garde"
          fieldPlaceholder=""
          readPlaceholder=""
          emptyReadOnly=""
          canStartEditing={() => false}
          editRequested
          onEditRequestServed={onEditRequestServed}
          onEditingChange={onEditingChange}
        />
      )
      expect(onEditRequestServed).toHaveBeenCalledTimes(1)
      expect(document.querySelector('textarea')).toBeNull()
      collect(observer.takeRecords())
      expect(mounted).toEqual([])
      expect(onEditingChange).not.toHaveBeenCalledWith(true)
      expect(outside).toHaveFocus()
    } finally {
      observer.disconnect()
      outside.remove()
    }
  })

  it('garde de l’hôte lue à ENTRÉE et F2 : refus = aucun champ', () => {
    let allowed = false
    renderField({ canStartEditing: () => allowed })
    const read = screen.getByTestId('dialogue-line-read')
    fireEvent.keyDown(read, { key: 'Enter' })
    fireEvent.keyDown(read, { key: 'F2' })
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    allowed = true
    fireEvent.keyDown(read, { key: 'F2' })
    expect(field()).toHaveFocus()
  })

  it('une frappe efface l’erreur de validation de la réplique du nœud, pas les autres', () => {
    useGraphStore.getState().setDocumentFieldErrors([
      { nodeId: 'N1', field: 'line', message: 'Réplique vide' },
      { nodeId: 'N1', field: 'speaker', message: 'Locuteur requis' },
    ])
    renderField()
    clickInSegment('speech', 0)
    fireEvent.change(field(), { target: { value: `${LINE} Bien.` } })
    expect(useGraphStore.getState().documentFieldErrors).toEqual([
      { nodeId: 'N1', field: 'speaker', message: 'Locuteur requis' },
    ])
  })

  it('CTRL+clic et ⌘+clic ne montent pas le champ (ouvrir dans le graphe)', () => {
    renderField()
    fireEvent.click(screen.getByTestId('dialogue-line-read'), { ctrlKey: true })
    fireEvent.click(screen.getByTestId('dialogue-line-read'), { metaKey: true })
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('survol : filet discret sur la lecture, retiré à la sortie et à l’entrée en écriture', () => {
    renderField()
    const read = screen.getByTestId('dialogue-line-read')
    fireEvent.mouseEnter(read)
    expect(read.style.boxShadow).toContain('inset 0 0 0 1px')
    fireEvent.mouseLeave(read)
    expect(read.style.boxShadow).toBe('')
    fireEvent.mouseEnter(read)
    clickInSegment('speech', 0)
    fireEvent.keyDown(field(), { key: 'Escape' })
    expect(screen.getByTestId('dialogue-line-read').style.boxShadow).toBe('')
  })

  it('variante Script : taille et interligne de l’apparence (19 px, 1,6 par défaut), en lecture comme en écriture', () => {
    renderField({ variant: 'script' })
    const read = screen.getByTestId('dialogue-line-read')
    expect(read.style.fontSize).toBe('var(--dg-reading-size, 19px)')
    expect(read.style.lineHeight).toBe('var(--dg-reading-line, 1.6)')
    clickInSegment('speech', 0)
    expect(field().style.fontSize).toBe('var(--dg-reading-size, 19px)')
    expect(field().style.lineHeight).toBe('var(--dg-reading-line, 1.6)')
  })

  it('demande d’édition acceptée : champ monté, curseur en fin, demande consommée', () => {
    renderField({ acceptEditRequest: true })
    act(() => useGraphViewStore.getState().requestNodeEdit('N1'))
    expect(field()).toHaveFocus()
    expect(field().selectionStart).toBe(LINE.length)
    expect(field().selectionEnd).toBe(LINE.length)
    expect(useGraphViewStore.getState().nodeEditRequest).toBeNull()
  })

  it('demande d’édition sans `acceptEditRequest` ou pour un autre nœud : rien, la demande reste', () => {
    renderField()
    act(() => useGraphViewStore.getState().requestNodeEdit('N1'))
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(useGraphViewStore.getState().nodeEditRequest).toBe('N1')
    cleanup()
    act(() => useGraphViewStore.getState().clearNodeEditRequest())

    renderField({ acceptEditRequest: true })
    act(() => useGraphViewStore.getState().requestNodeEdit('N2'))
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(useGraphViewStore.getState().nodeEditRequest).toBe('N2')
    act(() => useGraphViewStore.getState().clearNodeEditRequest())
  })

  it('demande d’édition en lecture seule : consommée, aucun champ', () => {
    renderField({ acceptEditRequest: true, readOnly: true })
    act(() => useGraphViewStore.getState().requestNodeEdit('N1'))
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(useGraphViewStore.getState().nodeEditRequest).toBeNull()
  })

  it('`readScrollable` faux : lecture tronquée sans défilement ni `nowheel`', () => {
    renderField({ maxHeight: 100, readScrollable: false })
    const read = screen.getByTestId('dialogue-line-read')
    expect(read.style.overflowY).toBe('hidden')
    expect(read.className).not.toContain('nowheel')
    expect(read.className).toContain('nodrag')
  })
})
