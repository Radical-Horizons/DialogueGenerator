/** Stories 17.11 / 18.8 — l'état d'enregistrement se lit dans le libellé, le détail en infobulle. */
import { Profiler } from 'react'
import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { useGraphStore } from '../../store/graphStore'
import { GraphSaveStatusIndicator } from './GraphSaveStatusIndicator'

type SaveState = Partial<
  Pick<ReturnType<typeof useGraphStore.getState>, 'syncStatus' | 'isSaving' | 'hasUnsavedChanges' | 'lastSavedAt' | 'lastSaveError'>
>

let renders = 0

function renderIndicator(state: SaveState = {}, filename: string | null = 'forgeron.json') {
  useGraphStore.setState({
    lastSaveError: null,
    isSaving: false,
    hasUnsavedChanges: false,
    lastSavedAt: new Date(2026, 11, 3, 11, 24).getTime(),
    syncStatus: 'synced',
    ...state,
  })
  render(
    <Profiler id="indicator" onRender={() => (renders += 1)}>
      <GraphSaveStatusIndicator activeDialogueFilename={filename} />
    </Profiler>,
  )
  renders = 0
}

const set = (state: SaveState) => act(() => useGraphStore.setState(state))

afterEach(() => useGraphStore.getState().resetGraph())

describe('GraphSaveStatusIndicator', () => {
  it('enregistré : « ENREGISTRÉ · hh:mm »', () => {
    renderIndicator()
    const indicator = screen.getByTestId('graph-save-status-mono')
    expect(indicator).toHaveTextContent('ENREGISTRÉ · 11:24')
    expect(indicator).toHaveAttribute('data-save-status', 'saved')
  })

  it('erreur : en toutes lettres, le message en infobulle', () => {
    renderIndicator({ syncStatus: 'error', lastSaveError: 'Accès refusé' })
    const indicator = screen.getByTestId('graph-save-status-mono')
    expect(indicator).toHaveTextContent("ÉCHEC D'ENREGISTREMENT")
    expect(indicator).toHaveAttribute('title', 'Accès refusé')
  })

  it('sans dialogue actif : rien', () => {
    renderIndicator({}, null)
    expect(screen.queryByTestId('graph-save-status-mono')).toBeNull()
  })

  it('suit la modification, l’envoi et l’acquittement, un rendu par libellé', () => {
    renderIndicator()
    const label = () => screen.getByTestId('graph-save-status-mono').textContent

    set({ hasUnsavedChanges: true })
    expect(label()).toContain('ENREGISTREMENT…')
    set({ isSaving: true })
    set({ hasUnsavedChanges: false })
    expect(label()).toContain('ENREGISTREMENT…')
    expect(renders).toBe(1)

    set({ isSaving: false, lastSavedAt: new Date(2026, 11, 3, 11, 25).getTime() })
    expect(label()).toBe('ENREGISTRÉ · 11:25')
    expect(renders).toBe(2)

    set({ syncStatus: 'error', lastSaveError: 'Accès refusé' })
    expect(label()).toBe("ÉCHEC D'ENREGISTREMENT")
  })
})
