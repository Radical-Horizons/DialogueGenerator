import { afterEach, describe, it, expect, vi } from 'vitest'
import { fireEvent, renderHook } from '@testing-library/react'
import {
  isStoreUndoField,
  isStoreUndoShortcut,
  STORE_UNDO_ATTRIBUTE,
  useKeyboardShortcuts,
} from './useKeyboardShortcuts'

function press(key: string, modifiers: KeyboardEventInit = {}): void {
  fireEvent.keyDown(window, { key, ...modifiers })
}

describe('useKeyboardShortcuts', () => {
  it('déclenche une seule fois quand plusieurs instances sont montées', () => {
    const handler = vi.fn()
    renderHook(() => useKeyboardShortcuts([{ key: 'ctrl+z', handler, description: 'annuler' }]))
    renderHook(() => useKeyboardShortcuts([{ key: 'ctrl+y', handler: vi.fn(), description: 'rétablir' }]))

    press('z', { ctrlKey: true })

    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('appelle le handler du dernier rendu, pas celui du montage', () => {
    const first = vi.fn()
    const second = vi.fn()
    const { rerender } = renderHook(
      ({ handler }) => useKeyboardShortcuts([{ key: 'ctrl+g', handler, description: 'générer' }]),
      { initialProps: { handler: first } },
    )

    rerender({ handler: second })
    press('g', { ctrlKey: true })

    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('lit `enabled` sur le dernier rendu', () => {
    const handler = vi.fn()
    const { rerender } = renderHook(
      ({ enabled }) => useKeyboardShortcuts([{ key: 'ctrl+g', handler, description: 'générer', enabled }]),
      { initialProps: { enabled: false } },
    )

    press('g', { ctrlKey: true })
    expect(handler).not.toHaveBeenCalled()

    rerender({ enabled: true })
    press('g', { ctrlKey: true })
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('ne confond pas ctrl+shift+z avec ctrl+z', () => {
    const undo = vi.fn()
    const redo = vi.fn()
    renderHook(() =>
      useKeyboardShortcuts([
        { key: 'ctrl+z', handler: undo, description: 'annuler' },
        { key: 'ctrl+shift+z', handler: redo, description: 'rétablir' },
      ]),
    )

    press('Z', { ctrlKey: true, shiftKey: true })

    expect(undo).not.toHaveBeenCalled()
    expect(redo).toHaveBeenCalledTimes(1)
  })

  it('une touche seule ne répond pas à sa combinaison avec Ctrl', () => {
    const pan = vi.fn()
    renderHook(() => useKeyboardShortcuts([{ key: 's', handler: pan, description: 'descendre' }]))

    press('s', { ctrlKey: true })
    expect(pan).not.toHaveBeenCalled()

    press('s')
    expect(pan).toHaveBeenCalledTimes(1)
  })

  it('accepte Maj sur un chiffre : AZERTY en a besoin pour produire la touche', () => {
    const handler = vi.fn()
    renderHook(() => useKeyboardShortcuts([{ key: 'ctrl+1', handler, description: 'section' }]))

    press('1', { ctrlKey: true, shiftKey: true })

    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('retire l’écouteur quand la dernière instance se démonte', () => {
    const handler = vi.fn()
    const { unmount } = renderHook(() =>
      useKeyboardShortcuts([{ key: 'ctrl+g', handler, description: 'générer' }]),
    )

    unmount()
    press('g', { ctrlKey: true })

    expect(handler).not.toHaveBeenCalled()
  })

  describe('champs `data-store-undo` (story 18.4)', () => {
    function storeUndoField(): HTMLTextAreaElement {
      const field = document.createElement('textarea')
      field.setAttribute(STORE_UNDO_ATTRIBUTE, '')
      document.body.appendChild(field)
      return field
    }

    afterEach(() => {
      document.body.innerHTML = ''
      vi.restoreAllMocks()
    })

    it('window et document ne sont pas des champs', () => {
      expect(isStoreUndoField(window)).toBe(false)
      expect(isStoreUndoField(document)).toBe(false)
    })

    it('CMD+Z répond sur Apple', () => {
      vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel')
      expect(isStoreUndoShortcut(new KeyboardEvent('keydown', { key: 'z', metaKey: true }))).toBe(true)
      expect(isStoreUndoShortcut(new KeyboardEvent('keydown', { key: 'z', metaKey: true, shiftKey: true }))).toBe(true)
    })

    it('sans undo du store enregistré, l’undo natif reste', () => {
      const field = storeUndoField()
      expect(fireEvent.keyDown(field, { key: 'z', ctrlKey: true })).toBe(true)
    })

    it('undo enregistré mais désactivé (pile vide) : l’undo natif est bloqué, le handler ne part pas', () => {
      const handler = vi.fn()
      renderHook(() =>
        useKeyboardShortcuts([{ key: 'ctrl+z', handler, description: 'annuler', enabled: () => false }]),
      )
      const field = storeUndoField()
      expect(fireEvent.keyDown(field, { key: 'z', ctrlKey: true })).toBe(false)
      expect(handler).not.toHaveBeenCalled()
    })

    it('undo enregistré : appliqué depuis le champ ; un champ sans attribut garde l’undo natif', () => {
      const handler = vi.fn()
      renderHook(() => useKeyboardShortcuts([{ key: 'ctrl+z', handler, description: 'annuler' }]))

      expect(fireEvent.keyDown(storeUndoField(), { key: 'z', ctrlKey: true })).toBe(false)
      expect(handler).toHaveBeenCalledTimes(1)

      const plain = document.createElement('textarea')
      document.body.appendChild(plain)
      expect(fireEvent.keyDown(plain, { key: 'z', ctrlKey: true })).toBe(true)
      expect(handler).toHaveBeenCalledTimes(1)
    })

    it('pendant une composition (IME), le champ garde la main', () => {
      const handler = vi.fn()
      renderHook(() => useKeyboardShortcuts([{ key: 'ctrl+z', handler, description: 'annuler' }]))
      expect(fireEvent.keyDown(storeUndoField(), { key: 'z', ctrlKey: true, isComposing: true })).toBe(true)
      expect(handler).not.toHaveBeenCalled()
    })
  })

  it('ALT+chiffre suit la touche physique (AZERTY : ALT+2 produit « é »), depuis un champ aussi', () => {
    const handler = vi.fn()
    renderHook(() => useKeyboardShortcuts([{ key: 'alt+2', handler, description: 'vue graphe' }]))

    press('é', { altKey: true, code: 'Digit2' })
    press('2', { altKey: true, code: 'Digit3' })
    press('é', { code: 'Digit2' })
    expect(handler).toHaveBeenCalledTimes(1)

    const field = document.body.appendChild(document.createElement('textarea'))
    fireEvent.keyDown(field, { key: 'é', altKey: true, code: 'Digit2' })
    expect(handler).toHaveBeenCalledTimes(2)
    // ALT+0201 écrit « É » au pavé numérique ; AltGr+2 écrit « ~ » et arrive en CTRL+ALT.
    fireEvent.keyDown(field, { key: '2', altKey: true, code: 'Numpad2' })
    fireEvent.keyDown(field, { key: '~', altKey: true, ctrlKey: true, code: 'Digit2' })
    field.remove()
    expect(handler).toHaveBeenCalledTimes(2)
  })
})
