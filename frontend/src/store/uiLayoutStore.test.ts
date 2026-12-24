/**
 * uiLayoutStore — minimap du graphe et onglet de l'inspecteur.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { useUiLayoutStore } from './uiLayoutStore'

describe('uiLayoutStore', () => {
  beforeEach(() => {
    useUiLayoutStore.setState({ inspectorTab: 'node', showGraphMinimap: false })
  })

  it('minimap du graphe masquée par défaut (écran 2e sans minimap)', () => {
    expect(useUiLayoutStore.getInitialState().showGraphMinimap).toBe(false)
  })

  it('toggleGraphMinimap affiche puis masque la minimap', () => {
    useUiLayoutStore.getState().toggleGraphMinimap()
    expect(useUiLayoutStore.getState().showGraphMinimap).toBe(true)
    useUiLayoutStore.getState().toggleGraphMinimap()
    expect(useUiLayoutStore.getState().showGraphMinimap).toBe(false)
  })

  it('toggleInspectorTab replie l’inspecteur quand on re-clique l’onglet actif', () => {
    useUiLayoutStore.getState().toggleInspectorTab('health')
    expect(useUiLayoutStore.getState().inspectorTab).toBe('health')
    useUiLayoutStore.getState().toggleInspectorTab('health')
    expect(useUiLayoutStore.getState().inspectorTab).toBeNull()
  })

  it('un seul onglet actif à la fois (pas d’empilement de panneaux)', () => {
    useUiLayoutStore.getState().toggleInspectorTab('quality')
    useUiLayoutStore.getState().toggleInspectorTab('cost')
    expect(useUiLayoutStore.getState().inspectorTab).toBe('cost')
  })
})
