/**
 * Route `/` (story 20.11 lot D) : sans section, l'ancienne page Générer mène au Script de la scène
 * chargée (ou nommée par `dialogue`), sinon à l'Accueil, sans entrée d'historique. Story 20.15 :
 * les sections Éditer et Graphe ne restent qu'avec le réglage « Ancien éditeur » ; sinon elles
 * mènent au Script et au Graphe de la scène.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import { DashboardRoute } from './DashboardRoute'
import { useGraphStore } from '../../store/graphStore'
import { useUiLayoutStore } from '../../store/uiLayoutStore'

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
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    useUiLayoutStore.setState({ legacyInspector: false })
  })
  afterEach(() => {
    cleanup()
    useUiLayoutStore.getState().setLegacyInspector(false)
  })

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

  it('R9-1 : réglage masqué, `/?section=edition&dialogue=forgeron.json` mène au Script, en remplacement', () => {
    renderAt('/?section=edition&dialogue=forgeron.json')
    const location = screen.getByTestId('location')
    expect(location).toHaveTextContent('/scene?scene=forgeron&vue=script')
    expect(location).toHaveAttribute('data-navigation', 'REPLACE')
    expect(screen.queryByTestId('dashboard')).toBeNull()
  })

  it('R9-1 : `/?section=graph&dialogue=forgeron.json` mène à la vue Graphe', () => {
    renderAt('/?section=graph&dialogue=forgeron.json')
    expect(screen.getByTestId('location')).toHaveTextContent('/scene?scene=forgeron&vue=graphe')
  })

  it.each(['/?section=graph', '/?section=edition'])('R9-2 : %s sans dialogue mène à l’Accueil', (url) => {
    renderAt(url)
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/scene$/)
  })

  it('section sans dialogue nommé : l’Accueil, même avec un document au graphe (arbre A/B, pas une scène)', () => {
    useGraphStore.setState({ documentId: 'ab-test-1-g1' })
    renderAt('/?section=graph')
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/scene$/)
  })

  it('arbre d’un essai A/B (`ab=1`) : la section Graphe reste ouverte, réglage masqué', () => {
    useGraphStore.setState({ documentId: 'ab-test-1-g1' })
    renderAt('/?section=graph&ab=1')
    expect(screen.getByTestId('dashboard')).toBeInTheDocument()
    expect(screen.queryByTestId('location')).toBeNull()
  })

  it('`ab=1` sans arbre A/B chargé : vue Graphe de la scène nommée (un vrai dialogue ouvert depuis là)', () => {
    useGraphStore.setState({ documentId: 'forgeron' })
    renderAt('/?section=graph&ab=1&dialogue=forgeron.json')
    expect(screen.getByTestId('location')).toHaveTextContent('/scene?scene=forgeron&vue=graphe')
  })

  it('`ab=1` ne garde que la section Graphe : Éditer redirige toujours', () => {
    renderAt('/?section=edition&ab=1')
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/scene$/)
  })

  it.each(['/?section=graph&dialogue=forgeron.json', '/?section=edition'])(
    'R9-3 : réglage affiché, %s reste sur `/`',
    (url) => {
      useUiLayoutStore.getState().setLegacyInspector(true)
      renderAt(url)
      expect(screen.getByTestId('dashboard')).toBeInTheDocument()
      expect(screen.queryByTestId('location')).toBeNull()
    },
  )

  it('réglage affiché, `/` sans section mène toujours au Script', () => {
    useUiLayoutStore.getState().setLegacyInspector(true)
    renderAt('/?dialogue=forgeron.json')
    expect(screen.getByTestId('location')).toHaveTextContent('/scene?scene=forgeron&vue=script')
  })
})
