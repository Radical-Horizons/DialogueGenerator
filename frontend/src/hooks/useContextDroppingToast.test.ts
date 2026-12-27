import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useTemplateSessionStore } from '../store/templateSessionStore'
import { useContextDroppingToast } from './useContextDroppingToast'

describe('useContextDroppingToast', () => {
  beforeEach(() => useTemplateSessionStore.setState({ contextDroppingWarning: null }))

  it('montre chaque avertissement une fois, y compris le même texte à la génération suivante', () => {
    const toast = vi.fn()
    const { rerender } = renderHook(() => useContextDroppingToast(toast))
    expect(toast).not.toHaveBeenCalled()

    const warn = () =>
      act(() => useTemplateSessionStore.getState().setContextDroppingWarning('Le lieu a été oublié.'))
    warn()
    rerender()
    expect(toast.mock.calls).toEqual([['Le lieu a été oublié.', 'warning']])

    warn()
    expect(toast).toHaveBeenCalledTimes(2)
  })
})
