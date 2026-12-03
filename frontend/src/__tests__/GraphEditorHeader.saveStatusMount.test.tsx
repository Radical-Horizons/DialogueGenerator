/**
 * Story 17.11 / 18.8 — un seul indicateur d'enregistrement, le même en barre large et étroite.
 */
import { cleanup, screen } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useGraphStore } from '../store/graphStore'
import { renderGraphEditorHeader, mockNarrowToolbar } from './graphEditorHeaderTestUtils'

const savedAt = new Date(2026, 11, 3, 11, 24).getTime()

describe('GraphEditorHeader - indicateur d’enregistrement unique (17.11, 18.8)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({ lastSavedAt: savedAt })
  })

  it.each([false, true])('narrow=%s : un seul libellé mono « ENREGISTRÉ · hh:mm »', (narrow) => {
    mockNarrowToolbar(narrow)
    renderGraphEditorHeader({ activeDialogueFilename: 'test.json' })
    const indicators = screen.getAllByTestId('graph-save-status-mono')
    expect(indicators).toHaveLength(1)
    expect(indicators[0]).toHaveTextContent('ENREGISTRÉ · 11:24')
    expect(indicators[0]).toHaveAttribute('data-save-status', 'saved')
    if (narrow) {
      expect(screen.getByTestId('graph-toolbar-row-status')).toContainElement(indicators[0])
    }
  })

  it('narrow : l’erreur s’écrit en toutes lettres avec le message en title', () => {
    mockNarrowToolbar(true)
    useGraphStore.setState({ syncStatus: 'error', lastSaveError: 'Accès refusé' })
    renderGraphEditorHeader({ activeDialogueFilename: 'test.json' })
    const indicator = screen.getByTestId('graph-save-status-mono')
    expect(indicator).toHaveTextContent("ÉCHEC D'ENREGISTREMENT")
    expect(indicator).toHaveAttribute('title', 'Accès refusé')
  })

  it('sans dialogue actif : aucun indicateur (confort et narrow)', () => {
    mockNarrowToolbar(false)
    renderGraphEditorHeader({ activeDialogueFilename: null, hasActiveDialogue: false })
    expect(screen.queryByTestId('graph-save-status-mono')).toBeNull()

    cleanup()
    vi.restoreAllMocks()
    mockNarrowToolbar(true)
    renderGraphEditorHeader({ activeDialogueFilename: null, hasActiveDialogue: false })
    expect(screen.queryByTestId('graph-save-status-mono')).toBeNull()
  })
})
