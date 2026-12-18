/**
 * Section Templates de `/profils` (story 20.27 lot B) : un arbre de l'essai A/B ouvert dans le
 * graphe mène à la section Graphe de `/`.
 */
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'

vi.mock('../generation/PresetSelector', () => ({
  PresetSelector: (props: { mode?: string; onAbGraphOpened?: () => void }) => (
    <button type="button" data-testid="ab-open-graph" data-mode={props.mode} onClick={() => props.onAbGraphOpened?.()}>
      Ouvrir dans le graphe
    </button>
  ),
}))

import { AB_TREE_HREF, TemplatesSection } from './TemplatesSection'

function LocationProbe() {
  const location = useLocation()
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>
}

describe('TemplatesSection', () => {
  it('catalogue en mode gestion ; « Ouvrir dans le graphe » navigue vers la section Graphe de /', () => {
    render(
      <MemoryRouter initialEntries={['/profils?section=templates']}>
        <TemplatesSection narrow={false} />
        <LocationProbe />
      </MemoryRouter>,
    )
    expect(screen.getByTestId('ab-open-graph')).toHaveAttribute('data-mode', 'manage')
    fireEvent.click(screen.getByTestId('ab-open-graph'))
    expect(AB_TREE_HREF).toBe('/?section=graph&ab=1')
    expect(screen.getByTestId('location')).toHaveTextContent('/?section=graph&ab=1')
  })
})
