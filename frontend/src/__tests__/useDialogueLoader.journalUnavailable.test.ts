/**
 * Story 20.28 : un navigateur sans journal local le dit une seule fois par session.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import {
  JOURNAL_UNAVAILABLE_WARNING,
  resetJournalUnavailableWarningForTests,
  useDialogueLoader,
} from '../hooks/useDialogueLoader'
import { useGraphStore } from '../store/graphStore'
import { useJournalAvailability } from '../utils/graphJournal'

vi.mock('../api/unityDialogues', () => ({ getUnityDialogue: vi.fn() }))
vi.mock('../api/documents', () => ({
  getDocument: vi.fn(),
  getLayout: vi.fn(),
  putDocument: vi.fn(),
  putLayout: vi.fn(),
}))
vi.mock('../api/graph', () => ({
  validateGraph: vi.fn(),
}))

beforeEach(() => {
  resetJournalUnavailableWarningForTests()
  useJournalAvailability.setState({ available: true })
  useGraphStore.getState().resetGraph()
})

afterEach(() => {
  useJournalAvailability.setState({ available: true })
})

const warnings = (toast: ReturnType<typeof vi.fn>) =>
  toast.mock.calls.filter(([message]) => message === JOURNAL_UNAVAILABLE_WARNING)

describe('useDialogueLoader — journal local indisponible', () => {
  it('journal disponible : aucun avertissement', () => {
    const toast = vi.fn()
    renderHook(() => useDialogueLoader(toast, null))
    expect(warnings(toast)).toHaveLength(0)
  })

  it('le journal se coupe : un seul avertissement, même après de nouveaux rendus', () => {
    const toast = vi.fn()
    const hook = renderHook(() => useDialogueLoader(toast, null))

    act(() => useJournalAvailability.setState({ available: false }))
    expect(warnings(toast)).toHaveLength(1)
    expect(warnings(toast)[0][1]).toBe('warning')

    hook.rerender()
    act(() => useGraphStore.setState({ documentId: 'autre' }))
    expect(warnings(toast)).toHaveLength(1)

    hook.unmount()
    renderHook(() => useDialogueLoader(toast, null))
    expect(warnings(toast)).toHaveLength(1)
  })
})
