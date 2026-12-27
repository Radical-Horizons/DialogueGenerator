/**
 * Story 20.18 lot B (R7-B1, R7-B2, R7-B3) : les champs écrits sur place au doigt.
 *
 * - Ouvert par un toucher : « Terminé » de 44 px, qui sort du champ (le texte est déjà au store).
 * - Ouvert à la souris ou au clavier : pas de « Terminé », rien ne change.
 * - Appui long au doigt sur le texte rendu : le `contextmenu` ne remonte pas au nœud ; le clic droit
 *   de la souris, si.
 * - Clavier logiciel : le champ ouvert au doigt est remonté au-dessus du viewport visible.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { IN_SITU_FIELD_HINT, IN_SITU_FIELD_TOUCH_HINT, InSituTextField } from './InSituTextField'
import { mockViewportWidth } from '../../test/mockViewportWidth'
import { InSituLineField } from './InSituLineField'
import { IN_SITU_DONE_LABEL } from './InSituDoneButton'

function TextHost({ onCommit = vi.fn() }: { onCommit?: (text: string) => void }) {
  const [value, setValue] = useState('Ah. Une présence.')
  return (
    <InSituTextField
      value={value}
      onCommit={(text) => {
        setValue(text)
        onCommit(text)
      }}
      targetKey="START:line"
      readOnly={false}
      label="Réplique"
      variant="script"
      testIdPrefix="line"
      fieldPlaceholder="Écrire"
      readPlaceholder="Écrire la réplique"
      emptyReadOnly="—"
    />
  )
}

function LineHost() {
  const [value, setValue] = useState('Grish')
  return (
    <InSituLineField
      value={value}
      onCommit={setValue}
      targetKey="START:speaker"
      readOnly={false}
      label="Locuteur"
      testIdPrefix="speaker"
      placeholder="PNJ"
    />
  )
}

/** Un appui : `pointerdown` du type voulu (lu par `inputModality`), puis le `click`. */
function press(element: Element, pointerType: 'touch' | 'mouse') {
  fireEvent(element, new PointerEvent('pointerdown', { bubbles: true, pointerType, pointerId: 1 }))
  fireEvent.click(element)
}

const doneButton = () => screen.queryByRole('button', { name: IN_SITU_DONE_LABEL })

describe('Champ écrit sur place au doigt (story 20.18 lot B)', () => {
  it('ouvert au doigt : « Terminé » de 44 px ; l’appui sort du champ, le texte est déjà écrit', () => {
    const onCommit = vi.fn()
    render(<TextHost onCommit={onCommit} />)
    press(screen.getByTestId('line-read'), 'touch')
    const field = screen.getByRole('textbox', { name: 'Réplique' })
    expect(field).toHaveFocus()
    const done = doneButton()!
    expect(done.style.height).toBe('44px')
    // Hors de l'ordre de TAB (la carte est un seul arrêt, story 18.9) ; pas d'ÉCHAP annoncé au doigt.
    expect(done).toHaveAttribute('tabindex', '-1')
    expect(field).toHaveAccessibleDescription(IN_SITU_FIELD_TOUCH_HINT)
    fireEvent.change(field, { target: { value: 'Encore toi.' } })
    expect(onCommit).toHaveBeenLastCalledWith('Encore toi.')
    // Le `mousedown` de compatibilité ne retire pas le focus : le bouton reste sous le doigt.
    const mouseDown = fireEvent.mouseDown(done)
    expect(mouseDown).toBe(false)
    fireEvent.mouseUp(done)
    fireEvent.click(done)
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getByTestId('line-read')).toHaveTextContent('Encore toi.')
    expect(onCommit).toHaveBeenCalledTimes(1)
  })

  it('ouvert à la souris : ni « Terminé » ni autre changement', () => {
    render(<TextHost />)
    press(screen.getByTestId('line-read'), 'mouse')
    expect(screen.getByRole('textbox', { name: 'Réplique' })).toHaveAccessibleDescription(IN_SITU_FIELD_HINT)
    expect(doneButton()).toBeNull()
  })

  it('locuteur ouvert au doigt : « Terminé » sous le champ, ENTRÉE du clavier logiciel annoncée « done »', () => {
    render(<LineHost />)
    press(screen.getByTestId('speaker-read'), 'touch')
    const field = screen.getByRole('textbox', { name: 'Locuteur' })
    expect(field).toHaveAttribute('enterkeyhint', 'done')
    fireEvent.change(field, { target: { value: 'Grish T’vok' } })
    fireEvent.click(doneButton()!)
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getByTestId('speaker-read')).toHaveTextContent('Grish T’vok')
  })

  it('locuteur rendu : sélectionnable au doigt seulement (un appui long y sélectionne)', () => {
    const { unmount } = render(<LineHost />)
    expect(screen.getByTestId('speaker-read').style.userSelect).toBe('')
    unmount()
    const viewport = mockViewportWidth(1300, { coarsePointer: true })
    try {
      render(<LineHost />)
      expect(screen.getByTestId('speaker-read').style.userSelect).toBe('text')
    } finally {
      viewport.restore()
    }
  })

  it('appui long au doigt sur le texte rendu : le contextmenu ne remonte pas ; le clic droit souris, si', () => {
    const onHostMenu = vi.fn()
    render(
      <div onContextMenu={onHostMenu}>
        <TextHost />
        <LineHost />
      </div>
    )
    for (const testId of ['line-read', 'speaker-read']) {
      const read = screen.getByTestId(testId)
      expect(read).toHaveClass('dg-in-situ-read')
      fireEvent(read, new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', pointerId: 2 }))
      fireEvent.contextMenu(read)
      expect(onHostMenu).not.toHaveBeenCalled()
      fireEvent(read, new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse', pointerId: 3 }))
      fireEvent.contextMenu(read)
      expect(onHostMenu).toHaveBeenCalledTimes(1)
      onHostMenu.mockClear()
    }
  })
})

describe('Champ gardé au-dessus du clavier logiciel (story 20.18 lot B, R7-B3)', () => {
  const original = window.visualViewport
  let viewport: EventTarget & { height: number; offsetTop: number }

  beforeEach(() => {
    viewport = Object.assign(new EventTarget(), { height: 800, offsetTop: 0 })
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport })
  })
  afterEach(() => {
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: original })
  })

  /** L'hôte dans un conteneur qui défile ; `raiseKeyboard` ne laisse que 400 px visibles. */
  function renderInScroller(host: JSX.Element) {
    render(
      <div data-testid="scroller" style={{ overflowY: 'auto' }}>
        {host}
      </div>
    )
    const scroller = screen.getByTestId('scroller')
    Object.defineProperty(scroller, 'scrollHeight', { configurable: true, value: 2000 })
    Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 700 })
    const raiseKeyboard = () =>
      act(() => {
        viewport.height = 400
        viewport.dispatchEvent(new Event('resize'))
      })
    return { scroller, raiseKeyboard }
  }
  const placeAt = (element: Element, top: number, bottom: number) => {
    element.getBoundingClientRect = () => ({ top, bottom }) as DOMRect
  }

  it('le clavier couvre le bas du champ : le conteneur qui défile avance du dépassement', () => {
    const { scroller, raiseKeyboard } = renderInScroller(<TextHost />)
    press(screen.getByTestId('line-read'), 'touch')
    placeAt(screen.getByTestId('line-field'), 500, 600)
    expect(scroller.scrollTop).toBe(0)
    // Le bas du champ (600) + 9 px d'air dépasse de 209 px.
    raiseKeyboard()
    expect(scroller.scrollTop).toBe(209)
  })

  it('locuteur : c’est son « Terminé », posé sous le champ, qui reste au-dessus du clavier', () => {
    const { scroller, raiseKeyboard } = renderInScroller(<LineHost />)
    press(screen.getByTestId('speaker-read'), 'touch')
    // Le champ tient encore dans les 400 px visibles ; « Terminé », qui en déborde, non.
    placeAt(screen.getByTestId('speaker-field'), 360, 380)
    placeAt(doneButton()!.parentElement!, 385, 429)
    raiseKeyboard()
    expect(scroller.scrollTop).toBe(38)
  })

  it('ouvert à la souris : rien ne bouge', () => {
    const { scroller, raiseKeyboard } = renderInScroller(<TextHost />)
    press(screen.getByTestId('line-read'), 'mouse')
    placeAt(screen.getByTestId('line-field'), 500, 600)
    raiseKeyboard()
    expect(scroller.scrollTop).toBe(0)
  })
})
