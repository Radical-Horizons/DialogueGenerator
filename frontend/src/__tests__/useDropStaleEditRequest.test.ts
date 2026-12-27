/**
 * Une demande d'édition que rien ne sert (carte hors écran) tombe quand l'auteur passe à autre
 * chose. Vécu : le champ s'ouvrait et prenait le focus au retour de la carte à l'écran.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, renderHook } from '@testing-library/react'
import { useDropStaleEditRequest } from '../hooks/useDropStaleEditRequest'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'

const view = () => useGraphViewStore.getState()
const pending = () => [view().nodeEditRequest, view().choiceEditRequest]
const select = (id: string | null) => useGraphStore.getState().setSelectedNode(id)
/** Une touche, puis la sélection qu'elle change. */
const selectByKey = (id: string | null) =>
  act(() => {
    fireEvent.keyDown(document.body, { key: 'Enter' })
    select(id)
  })

describe('useDropStaleEditRequest', () => {
  beforeEach(() => {
    act(() => {
      useGraphStore.getState().resetGraph()
      useGraphStore.setState({ documentId: 'scene.json', selectedNodeId: 'n0' })
      view().clearNodeEditRequest()
      view().clearChoiceEditRequest()
    })
    renderHook(() => useDropStaleEditRequest())
  })

  it('au clavier, la sélection de la réplique demandée garde la demande, une autre la fait tomber', () => {
    act(() => view().requestNodeEdit('n1'))
    selectByKey('n1')
    expect(view().nodeEditRequest).toBe('n1')
    selectByKey('n2')
    expect(view().nodeEditRequest).toBeNull()
  })

  it('désélectionner au clavier la fait tomber', () => {
    act(() => view().requestChoiceEdit('n0', 'c1'))
    selectByKey(null)
    expect(pending()).toEqual([null, null])
  })

  // Vécu : le champ ne s'ouvrait plus, la frappe allait aux raccourcis du graphe.
  it('le clic qui la pose change la sélection après elle : la demande reste', () => {
    act(() => {
      fireEvent.pointerDown(document.body)
      // « taper » d'un emplacement : réplique créée et sélectionnée, puis la carte d'où elle part.
      select('n1')
      view().requestNodeEdit('n1')
      select('n0')
    })
    expect(view().nodeEditRequest).toBe('n1')
    act(() => {
      fireEvent.pointerDown(document.body)
      // « + Réponse » d'une autre carte : React Flow vide la sélection avant de la poser.
      view().requestChoiceEdit('n2', 'c1')
      select(null)
      select('n2')
    })
    expect(pending()).toEqual([null, { nodeId: 'n2', choiceKey: 'c1' }])
  })

  it('posée par une touche (ENTRÉE sur « + Réponse »), elle tient aussi au changement de sélection du geste', () => {
    act(() => {
      fireEvent.keyDown(document.body, { key: 'Enter' })
      view().requestChoiceEdit('n2', 'c1')
      select(null)
      select('n2')
    })
    expect(view().choiceEditRequest).toEqual({ nodeId: 'n2', choiceKey: 'c1' })
  })

  it('changer de scène la fait tomber : deux scènes ont souvent une réplique du même id', () => {
    act(() => view().requestNodeEdit('START'))
    act(() => useGraphStore.setState({ documentId: 'autre.json' }))
    expect(view().nodeEditRequest).toBeNull()
  })

  it.each([
    ['clic', () => fireEvent.pointerDown(document.body)],
    ['molette', () => fireEvent.wheel(document.body)],
  ])('%s : la demande de réplique et celle de réponse tombent', (_name, gesture) => {
    act(() => {
      view().requestNodeEdit('n0')
      view().requestChoiceEdit('n0', 'c1')
    })
    act(() => void gesture())
    expect(pending()).toEqual([null, null])
  })

  it('taper ou enregistrer la laisse : le champ se monte parfois après les premières touches', () => {
    act(() => view().requestNodeEdit('n0'))
    act(() => {
      fireEvent.keyDown(document.body, { key: 'a' })
      useGraphStore.setState({ hasUnsavedChanges: true })
    })
    expect(view().nodeEditRequest).toBe('n0')
  })
})
