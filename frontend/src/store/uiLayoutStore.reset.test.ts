/**
 * Étanchéité des états d'écran (refonte 2026).
 *
 * Les écrans 2a–2e sont des **états** du même arbre DOM, pas des pages. Le risque
 * propre à ce choix est qu'un état fuite dans un autre : rester en mode écriture,
 * garder un inspecteur ouvert après avoir quitté le graphe.
 * Ces tests fixent le retour à l'état de repos.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { useUiLayoutStore } from './uiLayoutStore'

describe('étanchéité des états d’écran', () => {
  beforeEach(() => {
    useUiLayoutStore.setState({ inspectorTab: 'node', writingMode: false })
  })

  it('mode écriture et inspecteur sont indépendants : l’un ne force pas l’autre', () => {
    useUiLayoutStore.getState().setWritingMode(true)
    expect(useUiLayoutStore.getState().inspectorTab).toBe('node')

    useUiLayoutStore.getState().toggleInspectorTab('cost')
    expect(useUiLayoutStore.getState().writingMode).toBe(true)
  })

  it('sortir du mode écriture ne laisse aucun résidu dans le store', () => {
    useUiLayoutStore.getState().setWritingMode(true)
    useUiLayoutStore.getState().setWritingMode(false)
    expect(useUiLayoutStore.getState().writingMode).toBe(false)
  })
})
