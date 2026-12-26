/**
 * Story 18.7 : champs d'une ligne du locuteur et du titre, hors graphe. Store réel ; les raccourcis
 * d'undo sont ceux de `useGraphToolbar`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, createEvent, fireEvent, render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { useGraphStore } from '../../store/graphStore'
import { openScene } from '../../testFixtures/openScene'
import { graphUndoRedoShortcuts } from '../../hooks/useGraphToolbar'
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts'
import { matchingSpeakers, sceneCastNames } from '../../utils/speakerSuggestions'
import { DialogueSpeakerField } from './DialogueSpeakerField'
import { DialogueTitleField } from './DialogueTitleField'
import { FieldChainContext, FIELD_CHAIN_ATTR, chainStopProps, handleFieldChainKeyDown } from './fieldChain'

const ref = (name: string) => ({ entryId: null, name })
const SHEET = {
  npcs: [ref("Grish T'vok"), ref('Uresaïr')],
  pc: ref('Seigneuresse Uresaïr'),
  place: null,
  brief: '',
  linkedEntries: [],
}
const DATA = {
  id: 'N1',
  stableID: 'stable-1',
  speaker: 'Korga',
  title: 'Le pacte',
  line: 'Oui.',
  nextNode: 'N2',
  choices: [],
}

const loadNode = (data: Record<string, unknown> = DATA) =>
  openScene({
    nodes: [{ id: 'N1', type: 'dialogueNode', position: { x: 0, y: 0 }, data }],
    edges: [],
    scene: SHEET as never,
    undoStack: [],
    redoStack: [],
    hasUnsavedChanges: false,
  })

function Shortcuts({ children }: { children: ReactNode }) {
  useKeyboardShortcuts(graphUndoRedoShortcuts(false))
  return <>{children}</>
}

const dataOf = () => useGraphStore.getState().nodes[0].data as Record<string, unknown>
const speakerRead = () => screen.getByTestId('dialogue-speaker-read')
const titleRead = () => screen.getByTestId('dialogue-title-read')
const input = () => document.querySelector('input') as HTMLInputElement
const options = () => screen.queryAllByRole('option').map((o) => o.textContent)
const type = (value: string) => fireEvent.change(input(), { target: { value } })
const key = (name: string) => fireEvent.keyDown(input(), { key: name })

const renderSpeaker = (props: Partial<Parameters<typeof DialogueSpeakerField>[0]> = {}) =>
  render(<DialogueSpeakerField nodeId="N1" readOnly={false} placeholder="PNJ" {...props} />)
const renderTitle = (props: Partial<Parameters<typeof DialogueTitleField>[0]> = {}) =>
  render(
    <Shortcuts>
      <DialogueTitleField nodeId="N1" readOnly={false} {...props} />
    </Shortcuts>
  )

beforeEach(() => {
  useGraphStore.getState().resetGraph()
  loadNode()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  // jsdom ne mesure pas les plages : un test qui les simule ne doit pas déteindre.
  delete (Range.prototype as Partial<Range>).getBoundingClientRect
})

describe('suggestions de locuteur', () => {
  it('distribution de la fiche : PNJ puis PJ, sans doublon', () => {
    expect(sceneCastNames({ npcs: [ref('Grish'), ref('GRISH')], pc: ref('Uresaïr') })).toEqual(['Grish', 'Uresaïr'])
    expect(sceneCastNames({ npcs: [], pc: null })).toEqual([])
  })

  it.each(['grish tvok', "GRISH T'VOK", 'grish t’vok', 'tvok'])('« %s » retrouve Grish T’vok', (typed) => {
    expect(matchingSpeakers(sceneCastNames(SHEET), typed)).toEqual(["Grish T'vok"])
  })

  it('sans accents ni casse, dans l’ordre de la fiche', () => {
    expect(matchingSpeakers(sceneCastNames(SHEET), 'URESAIR')).toEqual(['Uresaïr', 'Seigneuresse Uresaïr'])
  })
})

describe('DialogueSpeakerField', () => {
  it('ouverture : toute la distribution, rien de présélectionné, rien d’écrit', () => {
    renderSpeaker()
    fireEvent.click(speakerRead())
    expect(input()).toHaveFocus()
    expect(input()).toHaveAttribute('data-store-undo')
    expect(input()).toHaveAttribute('role', 'combobox')
    expect(input()).toHaveAttribute('aria-expanded', 'true')
    expect(input()).toHaveAttribute('aria-controls', screen.getByRole('listbox').id)
    expect(input()).not.toHaveAttribute('aria-activedescendant')
    expect(options()).toEqual(["Grish T'vok", 'Uresaïr', 'Seigneuresse Uresaïr'])
    expect(useGraphStore.getState().hasUnsavedChanges).toBe(false)
    expect(dataOf()).toEqual(DATA)
  })

  it('« grish tvok » puis flèche et ENTRÉE : la graphie de la fiche, le champ se ferme', () => {
    renderSpeaker()
    fireEvent.click(speakerRead())
    type('grish tvok')
    expect(options()).toEqual(["Grish T'vok"])
    key('ArrowDown')
    const option = screen.getByRole('option')
    expect(option).toHaveAttribute('aria-selected', 'true')
    expect(input()).toHaveAttribute('aria-activedescendant', option.id)
    key('Enter')
    expect(dataOf()).toEqual({ ...DATA, speaker: "Grish T'vok" })
    expect(input()).toBeNull()
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(speakerRead()).toHaveFocus()
  })

  it('suggestion surlignée puis TAB dans la chaîne : la suggestion est prise, l’arrêt suivant reçoit le focus (story 18.9)', () => {
    render(
      <FieldChainContext.Provider value={{ chain: true, tabbable: false }}>
        <article
          {...{ [FIELD_CHAIN_ATTR]: '' }}
          onKeyDownCapture={(event) =>
            handleFieldChainKeyDown(event, { fromReads: true, onBoundary: () => false })
          }
        >
          <DialogueSpeakerField nodeId="N1" readOnly={false} placeholder="PNJ" />
          <button type="button" tabIndex={-1} {...chainStopProps}>
            Suivant
          </button>
        </article>
      </FieldChainContext.Provider>
    )
    fireEvent.click(speakerRead())
    type('grish tvok')
    key('ArrowDown')
    key('Tab')
    expect(dataOf()).toEqual({ ...DATA, speaker: "Grish T'vok" })
    expect(screen.getByRole('button', { name: 'Suivant' })).toHaveFocus()
  })

  it('« grish tvok » puis clic sur la suggestion : même résultat, le clic ne remonte pas à la carte', () => {
    const onHostClick = vi.fn()
    render(
      <div onClick={onHostClick}>
        <DialogueSpeakerField nodeId="N1" readOnly={false} placeholder="PNJ" />
      </div>
    )
    fireEvent.click(speakerRead())
    onHostClick.mockClear()
    type('grish tvok')
    // Le champ garde le focus : le perdre le fermerait avant le clic.
    expect(fireEvent.mouseDown(screen.getByRole('option'))).toBe(false)
    fireEvent.click(screen.getByRole('option'))
    expect(dataOf().speaker).toBe("Grish T'vok")
    expect(input()).toBeNull()
    expect(onHostClick).not.toHaveBeenCalled()
  })

  it('undo dans le champ ouvert : suggestions et choix repartent de l’ouverture, ENTRÉE garde le texte rendu', () => {
    renderSpeaker()
    fireEvent.click(speakerRead())
    type('uresa')
    key('ArrowDown')
    expect(options()).toEqual(['Uresaïr', 'Seigneuresse Uresaïr'])
    expect(input()).toHaveAttribute('aria-activedescendant')

    act(() => useGraphStore.getState().undo())
    expect(input().value).toBe('Korga')
    expect(options()).toEqual(["Grish T'vok", 'Uresaïr', 'Seigneuresse Uresaïr'])
    expect(input()).not.toHaveAttribute('aria-activedescendant')
    key('Enter')
    expect(dataOf().speaker).toBe('Korga')
  })

  it('hors fiche, ENTRÉE garde la saisie : donnée « passante », affichage en capitales', () => {
    renderSpeaker()
    fireEvent.click(speakerRead())
    type('passante')
    expect(options()).toEqual([])
    expect(input()).toHaveAttribute('aria-expanded', 'false')
    key('Enter')
    expect(dataOf().speaker).toBe('passante')
    expect(speakerRead()).toHaveTextContent('passante')
    expect(speakerRead().style.textTransform).toBe('uppercase')
  })

  it('ENTRÉE sans flèche garde la saisie même si une suggestion correspond', () => {
    renderSpeaker()
    fireEvent.click(speakerRead())
    type('grish')
    expect(options()).toHaveLength(1)
    key('Enter')
    expect(dataOf().speaker).toBe('grish')
  })

  it('flèches : un tour de liste repasse par la saisie', () => {
    renderSpeaker()
    fireEvent.click(speakerRead())
    key('ArrowUp')
    expect(screen.getAllByRole('option')[2]).toHaveAttribute('aria-selected', 'true')
    key('ArrowDown')
    expect(input()).not.toHaveAttribute('aria-activedescendant')
  })

  it('ÉCHAP sort sans prendre la suggestion surlignée', () => {
    renderSpeaker()
    fireEvent.click(speakerRead())
    key('ArrowDown')
    key('Escape')
    expect(dataOf().speaker).toBe('Korga')
    expect(input()).toBeNull()
  })

  it('fiche déduite du dialogue : la frappe en cours n’entre pas dans les suggestions', () => {
    useGraphStore.setState({ scene: null })
    renderSpeaker()
    fireEvent.click(speakerRead())
    type('Korg')
    expect(options()).toEqual(['Korga'])
  })

  it('sans locuteur : repli cliquable ; invité : le nom se lit, sans affordance', () => {
    loadNode({ ...DATA, speaker: '' })
    const { unmount } = renderSpeaker()
    expect(speakerRead()).toHaveTextContent('PNJ')
    expect(speakerRead()).toHaveAttribute('role', 'button')
    unmount()
    loadNode()
    renderSpeaker({ readOnly: true })
    expect(speakerRead()).toHaveTextContent('Korga')
    expect(speakerRead()).not.toHaveAttribute('role')
    expect(speakerRead()).not.toHaveAttribute('tabindex')
    fireEvent.click(speakerRead())
    expect(input()).toBeNull()
  })
})

describe('DialogueTitleField', () => {
  // Story 18.11 : le lore (« Uresaïr », « Valkazer ») ne se souligne pas en rouge.
  it('locuteur et titre sans correction orthographique du navigateur', () => {
    renderTitle()
    fireEvent.click(titleRead())
    expect(input()).toHaveAttribute('spellcheck', 'false')
    cleanup()
    renderSpeaker()
    fireEvent.click(speakerRead())
    expect(input()).toHaveAttribute('spellcheck', 'false')
  })

  it('le curseur se pose au point cliqué', () => {
    // 10 px par caractère.
    Range.prototype.getBoundingClientRect = function (this: Range) {
      return { left: this.startOffset * 10, width: 10 } as DOMRect
    }
    renderTitle()
    fireEvent.click(titleRead(), { clientX: 32 })
    expect(input().selectionStart).toBe(3)
    expect(input().selectionEnd).toBe(3)
  })

  it.each(['Enter', 'Escape'])('%s sort, garde le texte et ne remonte pas', (name) => {
    const onKeyDown = vi.fn()
    const onEditingChange = vi.fn()
    render(
      <div onKeyDown={onKeyDown}>
        <DialogueTitleField nodeId="N1" readOnly={false} onEditingChange={onEditingChange} />
      </div>
    )
    fireEvent.click(titleRead())
    expect(onEditingChange).toHaveBeenLastCalledWith(true)
    expect(input()).not.toHaveAttribute('role')
    type('Refus')
    key(name)
    expect(dataOf()).toEqual({ ...DATA, title: 'Refus' })
    expect(titleRead()).toHaveFocus()
    expect(onEditingChange).toHaveBeenLastCalledWith(false)
    expect(onKeyDown).not.toHaveBeenCalled()
  })

  it('un collage perd ses retours à la ligne', () => {
    renderTitle()
    fireEvent.click(titleRead())
    input().setSelectionRange(0, input().value.length)
    const paste = createEvent.paste(input(), { clipboardData: { getData: () => 'Refus\r\ndu pacte\n' } })
    fireEvent(input(), paste)
    expect(paste.defaultPrevented).toBe(true)
    expect(input().value).toBe('Refus du pacte')
    expect(dataOf().title).toBe('Refus du pacte')
  })

  it('vidé puis ÉCHAP : « Sans titre », rien d’autre ne change', () => {
    renderTitle()
    fireEvent.click(titleRead())
    type('')
    key('Escape')
    expect(titleRead()).toHaveTextContent('Sans titre')
    expect({ ...dataOf(), title: undefined }).toEqual({ ...DATA, title: undefined })
    expect(dataOf().title || '').toBe('')
  })

  it('sans titre en lecture seule : rien, ou le repli demandé par l’hôte', () => {
    loadNode({ ...DATA, title: undefined })
    const { unmount } = renderTitle({ readOnly: true })
    expect(screen.queryByTestId('dialogue-title-read')).toBeNull()
    unmount()
    renderTitle({ readOnly: true, emptyReadOnly: 'Ouverture' })
    expect(titleRead()).toHaveTextContent('Ouverture')
  })

  it('repli `displayName` : le champ s’ouvre dessus sans l’écrire ; vidé, il ne revient qu’en sortant', () => {
    loadNode({ ...DATA, title: undefined })
    renderTitle({ fallbackText: 'Échec critique' })
    fireEvent.click(titleRead())
    expect(input().value).toBe('Échec critique')
    expect(useGraphStore.getState().hasUnsavedChanges).toBe(false)

    type('Échec')
    expect(dataOf().title).toBe('Échec')
    type('')
    expect(input().value).toBe('')

    key('Escape')
    expect(titleRead()).toHaveTextContent('Échec critique')
  })

  it('MAJ et CTRL+CLIC restent à l’hôte ; `canStartEditing` faux aussi', () => {
    const { unmount } = renderTitle()
    fireEvent.click(titleRead(), { shiftKey: true })
    fireEvent.click(titleRead(), { ctrlKey: true })
    expect(input()).toBeNull()
    unmount()
    renderTitle({ canStartEditing: () => false })
    fireEvent.click(titleRead())
    fireEvent.keyDown(titleRead(), { key: 'Enter' })
    expect(input()).toBeNull()
  })

  it('clic avalé par d3 : rejoué si la carte ne s’est pas glissée, jamais en double', () => {
    vi.useFakeTimers()
    try {
      const clicks = vi.fn()
      const ui = (className: string) => (
        <div className={className} onClick={clicks}>
          <DialogueTitleField nodeId="N1" readOnly={false} />
        </div>
      )
      const { rerender } = render(ui('react-flow__node dragging'))
      const press = () => {
        fireEvent.pointerDown(titleRead(), { button: 0 })
        fireEvent.pointerUp(titleRead(), { button: 0 })
      }
      press()
      vi.runAllTimers()
      expect(clicks).not.toHaveBeenCalled()

      rerender(ui('react-flow__node'))
      press()
      act(() => void vi.runAllTimers())
      expect(clicks).toHaveBeenCalledTimes(1)
      expect(input()).toHaveFocus()

      key('Escape')
      press()
      fireEvent.click(titleRead())
      act(() => void vi.runAllTimers())
      expect(clicks).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('appui commencé sur la lecture puis sorti d’elle : aucun clic rejoué au relâchement', () => {
    vi.useFakeTimers()
    try {
      const clicks = vi.fn()
      render(
        <div className="react-flow__node" onClick={clicks}>
          <DialogueTitleField nodeId="N1" readOnly={false} />
        </div>
      )
      fireEvent.pointerDown(titleRead(), { button: 0 })
      fireEvent.pointerLeave(titleRead())
      fireEvent.pointerUp(titleRead(), { button: 0 })
      act(() => void vi.runAllTimers())
      expect(clicks).not.toHaveBeenCalled()
      expect(input()).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('au clavier : ENTRÉE ouvre, curseur en fin, nom et aide accessibles', () => {
    renderTitle()
    expect(titleRead()).toHaveAccessibleName('Titre : Le pacte, Entrée pour écrire')
    fireEvent.keyDown(titleRead(), { key: 'Enter' })
    expect(input()).toHaveAccessibleName('Titre')
    expect(input()).toHaveAccessibleDescription('Entrée ou Échap pour sortir')
    expect(input().selectionStart).toBe('Le pacte'.length)
    expect(within(screen.getByTestId('dialogue-title-field')).queryByRole('listbox')).toBeNull()
  })

  it('ESPACE ouvre aussi, curseur en fin ; tenue, sa répétition ne rouvre pas (story 18.9)', () => {
    renderTitle()
    fireEvent.keyDown(titleRead(), { key: ' ' })
    expect(input()).toHaveFocus()
    expect(input().selectionStart).toBe('Le pacte'.length)
    key('Escape')
    expect(fireEvent.keyDown(titleRead(), { key: ' ', repeat: true })).toBe(false)
    expect(input()).toBeNull()
  })

  it('ENTRÉE tenue : la répétition ne rouvre pas le champ et ne remonte pas à l’hôte', () => {
    const onHostKeyDown = vi.fn()
    render(
      <div onKeyDown={onHostKeyDown}>
        <DialogueTitleField nodeId="N1" readOnly={false} />
      </div>
    )
    fireEvent.click(titleRead())
    key('Enter')
    expect(titleRead()).toHaveFocus()
    expect(fireEvent.keyDown(titleRead(), { key: 'Enter', repeat: true })).toBe(false)
    expect(input()).toBeNull()
    expect(onHostKeyDown).not.toHaveBeenCalled()
  })

  it('focus perdu par un appui : le champ ne se ferme qu’une fois le clic relâché et traité', () => {
    vi.useFakeTimers()
    try {
      renderTitle()
      fireEvent.click(titleRead())
      fireEvent.pointerDown(document.body)
      act(() => input().blur())
      act(() => void vi.runAllTimers())
      expect(input()).not.toBeNull()
      fireEvent.pointerUp(document.body)
      expect(input()).not.toBeNull()
      act(() => void vi.runAllTimers())
      expect(input()).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it.each(['speaker', 'title'] as const)('une frappe efface l’erreur de `%s` du nœud, pas les autres', (field) => {
    const error = (nodeId: string, name: string) => ({ nodeId, field: name, message: 'À corriger' })
    const other = field === 'speaker' ? 'title' : 'speaker'
    useGraphStore.getState().setDocumentFieldErrors([error('N1', field), error('N1', other), error('N2', field)])
    if (field === 'speaker') renderSpeaker()
    else renderTitle()
    fireEvent.click(screen.getByTestId(`dialogue-${field}-read`))
    type('Autre')
    expect(useGraphStore.getState().documentFieldErrors).toEqual([error('N1', other), error('N2', field)])
  })

  it('quitter le champ le ferme ; perdre le droit d’écrire aussi', () => {
    const { rerender } = render(<DialogueTitleField nodeId="N1" readOnly={false} />)
    fireEvent.click(titleRead())
    fireEvent.blur(input())
    expect(input()).toBeNull()
    fireEvent.click(titleRead())
    rerender(<DialogueTitleField nodeId="N1" readOnly />)
    expect(input()).toBeNull()
  })
})
