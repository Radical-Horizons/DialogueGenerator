/** Stories 17.11 / 18.8 — l'état d'enregistrement se lit dans le libellé, le détail en infobulle. */
import type { ComponentProps } from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { GraphSaveStatusIndicator } from './GraphSaveStatusIndicator'

function renderIndicator(props: Partial<ComponentProps<typeof GraphSaveStatusIndicator>> = {}) {
  render(
    <GraphSaveStatusIndicator
      activeDialogueFilename="forgeron.json"
      lastSaveError={null}
      isGraphSaving={false}
      hasUnsavedChanges={false}
      lastSavedAt={new Date(2026, 11, 3, 11, 24).getTime()}
      syncStatus="synced"
      {...props}
    />,
  )
}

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
    renderIndicator({ activeDialogueFilename: null })
    expect(screen.queryByTestId('graph-save-status-mono')).toBeNull()
  })
})
