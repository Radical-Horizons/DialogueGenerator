/**
 * uiLayoutStore — minimap du graphe.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { useUiLayoutStore } from './uiLayoutStore'

describe('uiLayoutStore', () => {
  beforeEach(() => {
    useUiLayoutStore.setState({ showGraphMinimap: false })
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
})
