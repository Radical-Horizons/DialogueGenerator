/**
 * Règles communes aux deux champs écrits sur place (`InSituTextField`, `InSituLineField`) : la même
 * suite passe sur la réplique et sur le locuteur, pour qu'un geste ne diverge pas d'un champ à
 * l'autre. Ce qui est propre à l'un vit dans `DialogueLineField.test.tsx` et `InSituLineField.test.tsx`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, createEvent, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { FieldChainContext, enterChainStop, type FieldChainHost } from './fieldChain'
import { InSituLineField } from './InSituLineField'
import { InSituTextField } from './InSituTextField'

const TEXT = 'Grish parle.'

interface FieldProps {
  value: string
  onCommit: (text: string) => void
  targetKey?: string
  readOnly?: boolean
  onEditingChange?: (editing: boolean) => void
  canStartEditing?: () => boolean
}

const TextUnderTest = ({ targetKey = 'N1', readOnly = false, ...props }: FieldProps) => (
  <InSituTextField
    {...props}
    targetKey={targetKey}
    readOnly={readOnly}
    label="Champ"
    variant="card"
    testIdPrefix="champ"
    fieldPlaceholder="Écrire"
    readPlaceholder="Écrire la réplique…"
    emptyReadOnly="Vide"
  />
)
const LineUnderTest = ({ targetKey = 'N1', readOnly = false, ...props }: FieldProps) => (
  <InSituLineField
    {...props}
    targetKey={targetKey}
    readOnly={readOnly}
    label="Champ"
    testIdPrefix="champ"
    placeholder="PNJ"
  />
)

const read = () => screen.getByTestId('champ-read')
const field = () => screen.queryByRole('textbox', { name: 'Champ' }) as HTMLInputElement | HTMLTextAreaElement | null
const opened = () => {
  const element = field()
  if (!element) throw new Error('champ fermé')
  return element
}
/** Clic à la souris : `mousedown` d'abord, c'est lui que lit `inputModality`. */
const clickRead = () => {
  fireEvent.mouseDown(read())
  fireEvent.mouseUp(read())
  fireEvent.click(read())
}
const chainStop = () => screen.getByTestId('champ-read').closest<HTMLElement>('[data-chain-stop]')

afterEach(() => {
  delete (Range.prototype as Partial<Range>).getBoundingClientRect
})

describe.each([
  ['InSituTextField', TextUnderTest],
  ['InSituLineField', LineUnderTest],
])('%s : ouvrir, écrire, refermer', (_name, Field) => {
  /** Hôte à état : `value` suit la frappe, comme dans le store ; `store` y écrit de l'extérieur. */
  function renderHost(
    props: Partial<FieldProps> = {},
    { chain, onKeyDown, onMenu }: { chain?: FieldChainHost; onKeyDown?: () => void; onMenu?: () => void } = {}
  ) {
    const onCommit = vi.fn()
    let store: (text: string) => void = () => {}
    function Host(next: Partial<FieldProps>) {
      const [value, setValue] = useState(TEXT)
      store = setValue
      return (
        <div onKeyDown={onKeyDown} onContextMenu={onMenu} onDoubleClick={onMenu}>
          <FieldChainContext.Provider value={chain ?? { chain: false, tabbable: true }}>
            <Field
              value={value}
              onCommit={(text) => {
                onCommit(text)
                setValue(text)
              }}
              {...next}
            />
          </FieldChainContext.Provider>
          <button type="button">Ailleurs</button>
        </div>
      )
    }
    const { rerender } = render(<Host {...props} />)
    return {
      onCommit,
      store: (text: string) => act(() => store(text)),
      rerender: (next: Partial<FieldProps>) => rerender(<Host {...next} />),
    }
  }
  const elsewhere = () => screen.getByRole('button', { name: 'Ailleurs' })

  it('chaque frappe part aussitôt, une fois ; ouvrir, ÉCHAP et perdre le focus n’écrivent rien', () => {
    const { onCommit } = renderHost()
    clickRead()
    expect(onCommit).not.toHaveBeenCalled()
    fireEvent.change(opened(), { target: { value: 'Grish' } })
    fireEvent.change(opened(), { target: { value: 'Grish se' } })
    expect(onCommit.mock.calls).toEqual([['Grish'], ['Grish se']])
    fireEvent.keyDown(opened(), { key: 'Escape' })
    expect(read()).toHaveTextContent('Grish se')
    clickRead()
    act(() => elsewhere().focus())
    expect(field()).toBeNull()
    expect(onCommit).toHaveBeenCalledTimes(2)
  })

  it('ÉCHAP rend le focus à la lecture ; quitté pour un autre contrôle, le champ ne le reprend pas', () => {
    renderHost()
    clickRead()
    fireEvent.keyDown(opened(), { key: 'Escape' })
    expect(read()).toHaveFocus()
    clickRead()
    act(() => elsewhere().focus())
    expect(field()).toBeNull()
    expect(elsewhere()).toHaveFocus()
  })

  it('changer de cible ferme le champ sans déplacer le focus, et ne le rouvre pas au retour', () => {
    const { rerender } = renderHost()
    clickRead()
    rerender({ targetKey: 'N2' })
    expect(field()).toBeNull()
    expect(read()).not.toHaveFocus()
    rerender({ targetKey: 'N1' })
    expect(field()).toBeNull()
  })

  it('un changement du store remplace le texte du champ ouvert, curseur en fin de la zone changée', () => {
    const { store, onCommit } = renderHost()
    clickRead()
    fireEvent.change(opened(), { target: { value: 'Grish parle fort.' } })
    store(TEXT)
    expect(opened()).toHaveFocus()
    expect(opened().value).toBe(TEXT)
    expect(opened().selectionStart).toBe('Grish parle'.length)
    // Rétablir le texte tapé avant : c'est encore un changement du store, pas l'écho de la frappe.
    store('Grish parle fort.')
    expect(opened().value).toBe('Grish parle fort.')
    expect(onCommit).toHaveBeenCalledTimes(1)
  })

  it('un collage remplace la plage choisie en une écriture ; un presse-papiers sans texte n’écrit rien', () => {
    const { onCommit } = renderHost()
    clickRead()
    const paste = (text: string) => {
      const event = createEvent.paste(opened(), { clipboardData: { getData: () => text } })
      fireEvent(opened(), event)
      return event.defaultPrevented
    }
    opened().setSelectionRange(0, 'Grish'.length)
    expect(paste('')).toBe(true)
    expect(onCommit).not.toHaveBeenCalled()
    expect(paste('Uresaïr')).toBe(true)
    expect(onCommit.mock.calls).toEqual([['Uresaïr parle.']])
    expect(opened().value).toBe('Uresaïr parle.')
    expect(opened().selectionStart).toBe('Uresaïr'.length)
  })

  it('anneau de focus au clavier seulement', () => {
    renderHost()
    clickRead()
    expect(opened()).not.toHaveAttribute('data-focus-ring')
    fireEvent.keyDown(opened(), { key: 'Escape' })
    fireEvent.keyDown(read(), { key: 'Enter' })
    expect(opened()).toHaveAttribute('data-focus-ring', '')
  })

  it('ENTRÉE, ESPACE et F2 ouvrent, curseur en fin ; tenue, seule F2 ouvre encore', () => {
    const onKeyDown = vi.fn()
    renderHost({}, { onKeyDown })
    for (const key of ['Enter', ' ', 'F2']) {
      expect(fireEvent.keyDown(read(), { key })).toBe(false)
      expect(opened()).toHaveFocus()
      expect(opened().selectionStart).toBe(TEXT.length)
      fireEvent.keyDown(opened(), { key: 'Escape' })
    }
    expect(fireEvent.keyDown(read(), { key: 'Enter', repeat: true })).toBe(false)
    expect(field()).toBeNull()
    expect(onKeyDown).not.toHaveBeenCalled()
    fireEvent.keyDown(read(), { key: 'F2', repeat: true })
    expect(field()).not.toBeNull()
  })

  it('ouverture refusée par l’hôte : ni champ ni touche avalée, qui lui revient', () => {
    const onKeyDown = vi.fn()
    renderHost({ canStartEditing: () => false }, { onKeyDown })
    clickRead()
    expect(field()).toBeNull()
    expect(fireEvent.keyDown(read(), { key: 'Enter' })).toBe(true)
    expect(field()).toBeNull()
    expect(onKeyDown).toHaveBeenCalledTimes(1)
  })

  it('MAJ, CTRL et ⌘+clic restent à l’hôte', () => {
    renderHost()
    for (const modifier of [{ shiftKey: true }, { ctrlKey: true }, { metaKey: true }]) {
      fireEvent.click(read(), modifier)
      expect(field()).toBeNull()
    }
  })

  it('atteint par la chaîne de l’hôte : ouvert curseur en fin, sauf refus ; lecture seule, pas un arrêt', () => {
    let allowed = false
    const { rerender } = renderHost(
      { canStartEditing: () => allowed },
      { chain: { chain: true, tabbable: false } }
    )
    expect(read()).toHaveAttribute('tabindex', '-1')
    act(() => enterChainStop(chainStop()!))
    expect(field()).toBeNull()
    allowed = true
    act(() => enterChainStop(chainStop()!))
    expect(opened()).toHaveFocus()
    expect(opened().selectionStart).toBe(TEXT.length)
    expect(opened().closest('[data-chain-stop]')).not.toBeNull()
    rerender({ readOnly: true })
    expect(chainStop()).toBeNull()
  })

  it('hors chaîne : la lecture est un arrêt de TAB ; en lecture seule, ni rôle ni arrêt', () => {
    const { rerender } = renderHost()
    expect(read()).toHaveAttribute('tabindex', '0')
    expect(read()).toHaveAttribute('role', 'button')
    expect(chainStop()).toBeNull()
    rerender({ readOnly: true })
    expect(read()).not.toHaveAttribute('tabindex')
    expect(read()).not.toHaveAttribute('role')
  })

  it('survol : filet sur la lecture, absent au retour du champ et en lecture seule', () => {
    const { rerender } = renderHost()
    fireEvent.mouseEnter(read())
    expect(read().style.boxShadow).toContain('inset 0 0 0 1px')
    clickRead()
    fireEvent.keyDown(opened(), { key: 'Escape' })
    expect(read().style.boxShadow).toBe('')
    rerender({ readOnly: true })
    fireEvent.mouseEnter(read())
    expect(read().style.boxShadow).toBe('')
  })

  it('double-clic et clic droit dans le champ ouvert ne remontent pas à l’hôte', () => {
    const onMenu = vi.fn()
    renderHost({}, { onMenu })
    clickRead()
    fireEvent.doubleClick(opened())
    expect(fireEvent.contextMenu(opened())).toBe(true)
    expect(onMenu).not.toHaveBeenCalled()
  })

  it('l’hôte suit l’ouverture et la fermeture, une fois chacune, démontage compris', () => {
    const onEditingChange = vi.fn()
    const { rerender } = renderHost({ onEditingChange })
    clickRead()
    fireEvent.change(opened(), { target: { value: 'Grish' } })
    fireEvent.keyDown(opened(), { key: 'Escape' })
    expect(onEditingChange.mock.calls).toEqual([[true], [false]])
    clickRead()
    rerender({ onEditingChange, readOnly: true })
    expect(onEditingChange.mock.calls).toEqual([[true], [false], [true], [false]])
  })
})

describe('InSituLineField : ce qui lui est propre', () => {
  it.each(['Enter', 'Escape'])('%s rend le focus à l’hôte qui le demande (carte), sans passer par la lecture', (key) => {
    const onExit = vi.fn()
    render(
      <FieldChainContext.Provider value={{ chain: true, tabbable: false, onExit }}>
        <LineUnderTest value={TEXT} onCommit={vi.fn()} />
      </FieldChainContext.Provider>
    )
    clickRead()
    fireEvent.keyDown(opened(), { key })
    expect(onExit).toHaveBeenCalledTimes(1)
    expect(read()).not.toHaveFocus()
  })

  it('saisie composée (accent mort, IME) : ENTRÉE et ÉCHAP restent à la composition', () => {
    render(<LineUnderTest value={TEXT} onCommit={vi.fn()} />)
    clickRead()
    fireEvent.keyDown(opened(), { key: 'Enter', isComposing: true })
    fireEvent.keyDown(opened(), { key: 'Escape', isComposing: true })
    expect(opened()).toHaveFocus()
  })

  it('annulé jusqu’au texte vide : le champ ouvert remontre le repli, sans l’écrire', () => {
    const onCommit = vi.fn()
    const ui = (value: string) => (
      <InSituLineField
        value={value}
        fallbackText="Échec critique"
        onCommit={onCommit}
        targetKey="N1"
        readOnly={false}
        label="Champ"
        testIdPrefix="champ"
        placeholder="Sans titre"
      />
    )
    const { rerender } = render(ui(''))
    clickRead()
    fireEvent.change(opened(), { target: { value: 'Refus' } })
    rerender(ui('Refus'))
    rerender(ui(''))
    expect(opened().value).toBe('Échec critique')
    expect(onCommit).toHaveBeenCalledTimes(1)
  })
})

describe('InSituTextField : ce qui lui est propre', () => {
  const line = (props: Partial<Parameters<typeof InSituTextField>[0]> = {}) => (
    <InSituTextField
      value={TEXT}
      onCommit={vi.fn()}
      targetKey="N1"
      readOnly={false}
      label="Champ"
      variant="card"
      testIdPrefix="champ"
      fieldPlaceholder="Écrire"
      readPlaceholder="Écrire la réplique…"
      emptyReadOnly="Vide"
      {...props}
    />
  )
  const scrollHeight = (px: number) => vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(px)

  afterEach(() => vi.restoreAllMocks())

  it('le défilement de la lecture passe au champ ; une demande d’édition l’ouvre en bas', () => {
    scrollHeight(400)
    const { rerender } = render(line({ maxHeight: 100 }))
    read().scrollTop = 40
    clickRead()
    expect(opened().scrollTop).toBe(40)
    fireEvent.keyDown(opened(), { key: 'Escape' })
    const onEditRequestServed = vi.fn()
    rerender(line({ maxHeight: 100, editRequested: true, onEditRequestServed }))
    expect(onEditRequestServed).toHaveBeenCalledTimes(1)
    expect(opened().scrollTop).toBe(400)
    expect(opened().selectionStart).toBe(TEXT.length)
  })

  it('le champ grandit avec son texte, borné par `maxHeight`, et prend le focus à sa taille', () => {
    const height = scrollHeight(60)
    const focusedAt: string[] = []
    vi.spyOn(HTMLTextAreaElement.prototype, 'focus').mockImplementation(function (this: HTMLTextAreaElement) {
      focusedAt.push(this.style.height)
    })
    const { rerender } = render(line({ maxHeight: 100 }))
    clickRead()
    expect(focusedAt[0]).toBe('60px')
    height.mockReturnValue(400)
    rerender(line({ maxHeight: 100, value: `${TEXT}\n\n\n\n` }))
    expect(opened().style.height).toBe('100px')
    rerender(line({ value: `${TEXT}\n\n\n\n` }))
    expect(opened().style.height).toBe('400px')
  })

  it('lecture qui ne défile plus : elle reprend au début', () => {
    const { rerender } = render(line({ maxHeight: 100 }))
    read().scrollTop = 40
    rerender(line({ maxHeight: 100, readScrollable: false }))
    expect(read().scrollTop).toBe(0)
  })

  it('ENTRÉE reste au texte', () => {
    render(line())
    clickRead()
    expect(fireEvent.keyDown(opened(), { key: 'Enter' })).toBe(true)
    expect(opened()).toHaveFocus()
  })
})
