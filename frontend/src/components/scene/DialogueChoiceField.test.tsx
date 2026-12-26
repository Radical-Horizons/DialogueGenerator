/**
 * Story 18.6 (lot A) : champ d'écriture du texte d'une réponse. Store réel ; les raccourcis
 * d'undo sont ceux de `useGraphToolbar`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'
import type { ReactNode } from 'react'
import type { Node } from 'reactflow'
import { useGraphStore } from '../../store/graphStore'
import { openScene } from '../../testFixtures/openScene'
import { useGraphViewStore } from '../../store/graphViewStore'
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts'
import { graphUndoRedoShortcuts } from '../../hooks/useGraphToolbar'
import {
  DialogueChoiceField,
  DIALOGUE_CHOICE_EMPTY,
  DIALOGUE_CHOICE_FIELD_PLACEHOLDER,
} from './DialogueChoiceField'
import { DialogueLineField } from './DialogueLineField'

function dialogueNode(): Node {
  return {
    id: 'N1',
    type: 'dialogueNode',
    position: { x: 0, y: 0 },
    data: {
      id: 'N1',
      speaker: 'PNJ',
      line: 'Bonjour',
      choices: [
        { choiceId: 'c1', text: '*Il hésite.* Oui', targetNode: 'N2' },
        { text: 'Non', targetNode: 'N3' },
      ],
    },
  }
}

function Shortcuts({ children }: { children: ReactNode }) {
  useKeyboardShortcuts(graphUndoRedoShortcuts(false))
  return <>{children}</>
}

function renderField(props: Partial<Parameters<typeof DialogueChoiceField>[0]> = {}) {
  return render(
    <Shortcuts>
      <DialogueChoiceField nodeId="N1" choiceKey="c1" readOnly={false} variant="card" label="Réponse 01" {...props} />
    </Shortcuts>,
  )
}

const choicesInStore = () =>
  useGraphStore.getState().nodes.find((n) => n.id === 'N1')?.data.choices as Array<Record<string, unknown>>
const field = (name = 'Réponse 01') => screen.getByRole('textbox', { name }) as HTMLTextAreaElement

beforeEach(() => {
  useGraphStore.getState().resetGraph()
  openScene({
    nodes: [dialogueNode()],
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

describe('DialogueChoiceField', () => {
  it('un clic dans la parole monte le champ, texte brut `*…*` compris, curseur au point cliqué', () => {
    renderField()
    const segment = document.querySelector<HTMLElement>('[data-segment="speech"]')!
    const range = document.createRange()
    range.setStart(segment.firstChild!, 1)
    range.collapse(true)
    window.getSelection()!.removeAllRanges()
    window.getSelection()!.addRange(range)
    fireEvent.click(segment)

    expect(field()).toHaveFocus()
    expect(field().value).toBe('*Il hésite.* Oui')
    expect(field().selectionStart).toBe('*Il hésite.* O'.length)
    expect(field()).toHaveAttribute('data-store-undo')
    expect(field()).toHaveAttribute('placeholder', DIALOGUE_CHOICE_FIELD_PLACEHOLDER)
  })

  it('la lecture laisse la molette au canvas (jamais de défilement interne)', () => {
    renderField()
    const read = screen.getByTestId('dialogue-choice-read')
    expect(read).toHaveClass('nodrag', 'nopan')
    expect(read).not.toHaveClass('nowheel')
  })

  it('chaque frappe écrit le texte de cette réponse seulement, liens intacts', () => {
    renderField()
    fireEvent.click(screen.getByTestId('dialogue-choice-read'))
    fireEvent.change(field(), { target: { value: 'Oui, volontiers' } })

    expect(choicesInStore()).toEqual([
      { choiceId: 'c1', text: 'Oui, volontiers', targetNode: 'N2' },
      { text: 'Non', targetNode: 'N3' },
    ])
    expect(field()).toHaveFocus()
  })

  it('réponse sans choiceId : adressée par sa clé d’index', () => {
    renderField({ choiceKey: '__idx_1', label: 'Réponse 02' })
    expect(screen.getByTestId('dialogue-choice-read')).toHaveTextContent('Non')
    fireEvent.click(screen.getByTestId('dialogue-choice-read'))
    fireEvent.change(field('Réponse 02'), { target: { value: 'Jamais' } })
    expect(choicesInStore()[1]).toEqual({ text: 'Jamais', targetNode: 'N3' })
  })

  it('vidée puis ÉCHAP : la réponse reste, `choiceId` gardé, « Réponse vide » en lecture', () => {
    renderField({ describedBy: 'warn' })
    fireEvent.click(screen.getByTestId('dialogue-choice-read'))
    fireEvent.change(field(), { target: { value: '' } })
    fireEvent.keyDown(field(), { key: 'Escape' })

    expect(screen.queryByRole('textbox')).toBeNull()
    expect(choicesInStore()).toHaveLength(2)
    expect(choicesInStore()[0]).toEqual({ choiceId: 'c1', text: '', targetNode: 'N2' })
    expect(screen.getByTestId('dialogue-choice-read')).toHaveTextContent(DIALOGUE_CHOICE_EMPTY)
    expect(screen.getByTestId('dialogue-choice-read')).toHaveFocus()
  })

  it('la mention « réponse vide » de l’hôte est liée au champ et à la lecture', () => {
    renderField({ describedBy: 'warn' })
    expect(screen.getByTestId('dialogue-choice-read')).toHaveAttribute('aria-describedby', 'warn')
    fireEvent.click(screen.getByTestId('dialogue-choice-read'))
    expect(field().getAttribute('aria-describedby')?.split(' ')).toContain('warn')
  })

  it('lecture seule : aucun champ, aucun rôle de bouton, clic sans effet', () => {
    renderField({ readOnly: true })
    const read = screen.getByTestId('dialogue-choice-read')
    expect(read).not.toHaveAttribute('role')
    fireEvent.click(read)
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('garde de l’hôte lue au clic : refus = aucun champ', () => {
    renderField({ canStartEditing: () => false })
    fireEvent.click(screen.getByTestId('dialogue-choice-read'))
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('la frappe efface l’erreur de validation du texte de cette réponse, pas les autres', () => {
    useGraphStore.setState({
      documentFieldErrors: [
        { nodeId: 'N1', field: 'choices.0.text', message: 'vide' },
        { nodeId: 'N1', field: 'line', message: 'autre' },
      ],
    } as never)
    renderField()
    fireEvent.click(screen.getByTestId('dialogue-choice-read'))
    fireEvent.change(field(), { target: { value: 'Oui' } })
    expect(useGraphStore.getState().documentFieldErrors.map((e) => e.field)).toEqual(['line'])
  })

  it("CTRL+Z passe par l'undo du store et le champ montre le texte restauré", () => {
    vi.spyOn(Date, 'now').mockReturnValue(5_000_000)
    renderField()
    fireEvent.click(screen.getByTestId('dialogue-choice-read'))
    fireEvent.change(field(), { target: { value: 'Oui !' } })
    const prevented = !fireEvent.keyDown(field(), { key: 'z', ctrlKey: true })
    expect(prevented).toBe(true)
    expect(choicesInStore()[0].text).toBe('*Il hésite.* Oui')
    expect(field().value).toBe('*Il hésite.* Oui')
  })

  it('la demande d’édition du nœud ouvre la réplique, pas la réponse', () => {
    render(
      <>
        <DialogueLineField nodeId="N1" readOnly={false} acceptEditRequest />
        <DialogueChoiceField nodeId="N1" choiceKey="c1" readOnly={false} variant="script" label="Réponse 01" />
      </>,
    )
    act(() => useGraphViewStore.getState().requestNodeEdit('N1'))
    expect(screen.getByRole('textbox', { name: 'Texte de la réplique' })).toHaveFocus()
    expect(screen.queryByRole('textbox', { name: 'Réponse 01' })).toBeNull()
  })

  it('variantes : carte sans 13,5 px / 1,5 ; bloc sans 15 px / 1,55', () => {
    const { unmount } = renderField()
    expect(screen.getByTestId('dialogue-choice-read')).toHaveStyle({ fontSize: '13.5px', lineHeight: '1.5' })
    unmount()
    renderField({ variant: 'script' })
    expect(screen.getByTestId('dialogue-choice-read')).toHaveStyle({ fontSize: '15px', lineHeight: '1.55' })
  })
})

describe('DialogueChoiceField — demande d’édition (story 18.6, lot B)', () => {
  afterEach(() => {
    act(() => useGraphViewStore.getState().clearChoiceEditRequest())
  })

  it('« + Réponse » : la demande ouvre le champ de cette réponse, curseur en fin, puis est servie', () => {
    renderField({ acceptEditRequest: true })
    act(() => useGraphViewStore.getState().requestChoiceEdit('N1', 'c1'))
    expect(field()).toHaveFocus()
    expect(field().selectionStart).toBe(field().value.length)
    expect(useGraphViewStore.getState().choiceEditRequest).toBeNull()
  })

  it('demande d’une autre réponse ou hôte masqué : le champ reste fermé', () => {
    renderField({ acceptEditRequest: true })
    act(() => useGraphViewStore.getState().requestChoiceEdit('N1', '__idx_1'))
    expect(screen.queryByRole('textbox')).toBeNull()
    cleanup()
    renderField({ acceptEditRequest: false })
    act(() => useGraphViewStore.getState().requestChoiceEdit('N1', 'c1'))
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(useGraphViewStore.getState().choiceEditRequest).toEqual({ nodeId: 'N1', choiceKey: 'c1' })
  })
})
