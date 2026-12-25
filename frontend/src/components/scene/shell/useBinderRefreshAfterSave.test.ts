import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { BINDER_REFRESH_MS, useBinderRefreshAfterSave } from './useBinderRefreshAfterSave'

let revision = 0
const save = (documentId = 'forgeron') =>
  act(() => useGraphViewStore.getState().notifyDocumentSaved({ documentId, revision: ++revision }))
const setTitle = (title: string) =>
  useGraphStore.setState((s) => ({ dialogueMetadata: { ...s.dialogueMetadata, title } }))

describe('useBinderRefreshAfterSave', () => {
  const refresh = vi.fn()
  const mount = (sceneId: string | null = 'forgeron') =>
    renderHook(({ scene }) => useBinderRefreshAfterSave(scene, refresh), { initialProps: { scene: sceneId } })

  beforeEach(() => {
    vi.useFakeTimers()
    refresh.mockClear()
    useGraphViewStore.setState({ documentSaved: null })
    setTitle('Le forgeron')
  })
  afterEach(() => {
    vi.useRealTimers()
    useGraphViewStore.setState({ documentSaved: null })
  })

  it('dix enregistrements en une rafale : une relecture tout de suite, une dernière au bout du délai', () => {
    mount()
    for (let i = 0; i < 10; i++) {
      save()
      act(() => vi.advanceTimersByTime(1_000))
    }
    expect(refresh).toHaveBeenCalledTimes(1)
    act(() => vi.advanceTimersByTime(BINDER_REFRESH_MS))
    expect(refresh).toHaveBeenCalledTimes(2)
    act(() => vi.advanceTimersByTime(BINDER_REFRESH_MS * 3))
    expect(refresh).toHaveBeenCalledTimes(2)
  })

  it('titre changé : relu aussitôt', () => {
    mount()
    save()
    setTitle('La forge éteinte')
    save()
    expect(refresh).toHaveBeenCalledTimes(2)
  })

  it('scène quittée avec une relecture en attente : relu aussitôt, sans second appel', () => {
    const { rerender } = mount()
    save()
    save()
    expect(refresh).toHaveBeenCalledTimes(1)
    rerender({ scene: null })
    expect(refresh).toHaveBeenCalledTimes(2)
    act(() => vi.advanceTimersByTime(BINDER_REFRESH_MS * 2))
    expect(refresh).toHaveBeenCalledTimes(2)
  })

  it('enregistrement du départ, arrivé une fois l’Accueil affiché : relu aussitôt', () => {
    const { rerender } = mount()
    save()
    rerender({ scene: null })
    refresh.mockClear()
    save()
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('ouvrir une autre scène ne rejoue pas le dernier enregistrement', () => {
    const { rerender } = mount()
    save()
    refresh.mockClear()
    rerender({ scene: 'voknir' })
    expect(refresh).not.toHaveBeenCalled()
  })
})
