import { act, renderHook } from '@testing-library/react'
import { networkFailure } from '../../testFixtures/apiErrors'
import { toastManager } from '../../store/toastStore'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore, type SceneCheckKind } from '../../store/graphViewStore'
import { useSceneCheckRequest } from './useSceneCheckRequest'

const original = useGraphStore.getState()
const validateGraph = vi.fn(async () => {})
const validateLoreExplicit = vi.fn(async () => {})
const requestRevealGraph = vi.fn()
const reveal = useGraphViewStore.getState().requestRevealGraph

beforeEach(() => {
  vi.clearAllMocks()
  useGraphStore.setState({ validateGraph, validateLoreExplicit })
  useGraphViewStore.setState({ requestRevealGraph })
})

afterEach(() => {
  useGraphStore.setState({
    validateGraph: original.validateGraph,
    validateLoreExplicit: original.validateLoreExplicit,
  })
  useGraphViewStore.setState({ requestRevealGraph: reveal, sceneCheckRequest: null })
})

it.each([
  ['cycles', 'validation', validateGraph],
  ['lore', 'validation', validateLoreExplicit],
  ['quality', 'qualité', null],
  ['context', 'contexte', null],
] as const)('« %s » ouvre le panneau %s une seule fois et montre le graphe', (kind, panel, validation) => {
  const setters = {
    setShowValidationPanel: vi.fn(),
    setShowQualityLlmPanel: vi.fn(),
    setShowContextDroppingPanel: vi.fn(),
  }
  const { rerender } = renderHook(() => useSceneCheckRequest(setters))
  act(() => useGraphViewStore.getState().requestSceneCheck(kind satisfies SceneCheckKind))
  rerender()

  const opened = {
    validation: setters.setShowValidationPanel.mock.calls,
    qualité: setters.setShowQualityLlmPanel.mock.calls,
    contexte: setters.setShowContextDroppingPanel.mock.calls,
  }
  expect(opened).toEqual({ validation: [], qualité: [], contexte: [], [panel]: [[true]] })
  for (const check of [validateGraph, validateLoreExplicit]) {
    expect(check).toHaveBeenCalledTimes(check === validation ? 1 : 0)
  }
  expect(requestRevealGraph).toHaveBeenCalledTimes(1)
  expect(useGraphViewStore.getState().sceneCheckRequest).toBeNull()
})

it.each([
  ['cycles', validateGraph],
  ['lore', validateLoreExplicit],
] as const)('« %s » en panne : dite, l’ancien résultat ne passe pas pour le nouveau', async (kind, check) => {
  const show = vi.spyOn(toastManager, 'show')
  check.mockRejectedValueOnce(networkFailure())
  renderHook(() =>
    useSceneCheckRequest({
      setShowValidationPanel: vi.fn(),
      setShowQualityLlmPanel: vi.fn(),
      setShowContextDroppingPanel: vi.fn(),
    }),
  )
  await act(async () => useGraphViewStore.getState().requestSceneCheck(kind))
  expect(show).toHaveBeenCalledExactlyOnceWith('Vérification impossible : serveur injoignable.', 'error')
  show.mockRestore()
})
