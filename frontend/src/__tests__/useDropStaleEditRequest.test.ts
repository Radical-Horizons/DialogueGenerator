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

  it('la sélection de la réplique demandée garde la demande, une autre la fait tomber', () => {
    act(() => view().requestNodeEdit('n1'))
    act(() => useGraphStore.getState().setSelectedNode('n1'))
    expect(view().nodeEditRequest).toBe('n1')
    act(() => useGraphStore.getState().setSelectedNode('n2'))
    expect(view().nodeEditRequest).toBeNull()
  })

  it('désélectionner la fait tomber', () => {
    act(() => view().requestChoiceEdit('n0', 'c1'))
    act(() => useGraphStore.getState().setSelectedNode(null))
    expect(pending()).toEqual([null, null])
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
