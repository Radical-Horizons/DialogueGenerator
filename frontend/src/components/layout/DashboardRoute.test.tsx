/**
 * Route `/` (story 20.11 lot D) : sans section, l'ancienne page Générer mène au Script de la scène
 * chargée (ou nommée par `dialogue`), sinon à l'Accueil, sans entrée d'historique ; les sections
 * Éditer et Graphe restent.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import { DashboardRoute } from './DashboardRoute'
import { useGraphStore } from '../../store/graphStore'

function Probe() {
  const location = useLocation()
  const navigationType = useNavigationType()
  return <output data-testid="location" data-navigation={navigationType}>{`${location.pathname}${location.search}`}</output>
}

function renderAt(url: string) {
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route
          path="/"
          element={
            <DashboardRoute>
              <div data-testid="dashboard" />
            </DashboardRoute>
          }
        />
        <Route path="/scene" element={<Probe />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('DashboardRoute', () => {
  beforeEach(() => useGraphStore.getState().resetGraph())
  afterEach(cleanup)

  it('`/` avec une scène chargée : Script de cette scène, en remplacement', () => {
    useGraphStore.setState({ documentId: 'voknir_latelier_du_cartographe' })
    renderAt('/')
    const location = screen.getByTestId('location')
    expect(location).toHaveTextContent('/scene?scene=voknir_latelier_du_cartographe&vue=script')
    expect(location).toHaveAttribute('data-navigation', 'REPLACE')
  })

  it('`/` sans scène chargée : l’Accueil des scènes', () => {
    renderAt('/')
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/scene$/)
  })

  it('`dialogue` nommé dans l’adresse sans section : cette scène prime', () => {
    useGraphStore.setState({ documentId: 'autre' })
    renderAt('/?dialogue=forgeron.json')
    expect(screen.getByTestId('location')).toHaveTextContent('/scene?scene=forgeron&vue=script')
  })

  it.each(['/?section=graph&dialogue=forgeron.json', '/?section=edition'])('%s reste sur `/`', (url) => {
    renderAt(url)
    expect(screen.getByTestId('dashboard')).toBeInTheDocument()
    expect(screen.queryByTestId('location')).toBeNull()
  })
})
