/**
 * Story 2.13 FR34 AC #1 #5: useGraphToolbar.handleAutoLayout appelle applyAutoLayout avec la direction.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useGraphToolbar } from '../hooks/useGraphToolbar'
import { useGraphStore } from '../store/graphStore'

vi.mock('../api/graph', () => ({
  saveGraphAndWrite: vi.fn(),
  generateNode: vi.fn(),
  validateGraph: vi.fn(),
}))

const toastMock = vi.fn()

describe('useGraphToolbar - handleAutoLayout (Story 2.13)', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    toastMock.mockClear()
  })

  it('handleAutoLayout(direction) calls store.applyAutoLayout(direction)', () => {
    const applySpy = vi.spyOn(useGraphStore.getState(), 'applyAutoLayout').mockReturnValue(undefined)

    const { result } = renderHook(() =>
      useGraphToolbar(toastMock, 'test.json', false, false, 'LR')
    )

    act(() => result.current.handleAutoLayout('TB'))

    expect(applySpy).toHaveBeenCalledWith('TB')
    applySpy.mockRestore()
  })
})
