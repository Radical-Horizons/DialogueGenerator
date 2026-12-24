/**
 * Route `/` : aucune page n'y vit. Sans section, le Script de la scène nommée par `dialogue` ou
 * chargée, sinon l'Accueil ; les anciens favoris des sections Éditer et Graphe mènent au Script et
 * au Graphe de la scène qu'ils nomment. Jamais d'entrée d'historique.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import { RootRedirect } from './RootRedirect'
import { useGraphStore } from '../../../store/graphStore'

function Probe() {
  const location = useLocation()
  const navigationType = useNavigationType()
  return <output data-testid="location" data-navigation={navigationType}>{`${location.pathname}${location.search}`}</output>
}

function renderAt(url: string) {
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/" element={<RootRedirect />} />
        <Route path="/scene" element={<Probe />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('RootRedirect', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
  })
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

  it('`/?section=edition&dialogue=forgeron.json` mène au Script, en remplacement', () => {
    renderAt('/?section=edition&dialogue=forgeron.json')
    const location = screen.getByTestId('location')
    expect(location).toHaveTextContent('/scene?scene=forgeron&vue=script')
    expect(location).toHaveAttribute('data-navigation', 'REPLACE')
  })

  it('`/?section=graph&dialogue=forgeron.json` mène à la vue Graphe', () => {
    renderAt('/?section=graph&dialogue=forgeron.json')
    expect(screen.getByTestId('location')).toHaveTextContent('/scene?scene=forgeron&vue=graphe')
  })

  it.each(['/?section=graph', '/?section=edition', '/?section=graph&ab=1'])(
    '%s sans dialogue nommé mène à l’Accueil, même avec une scène chargée',
    (url) => {
      useGraphStore.setState({ documentId: 'forgeron' })
      renderAt(url)
      expect(screen.getByTestId('location')).toHaveTextContent(/^\/scene$/)
    },
  )
})
