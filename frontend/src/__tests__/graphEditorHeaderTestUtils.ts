/**
 * Fixtures partagées pour les tests GraphEditorHeader (Story 17.11).
 */
import { createElement, type ComponentProps } from 'react'
import { render } from '@testing-library/react'
import { onTestFinished } from 'vitest'
import type { UseGraphToolbarReturn } from '../hooks/useGraphToolbar'
import { useAuthStore } from '../store/authStore'
import { useGraphStore } from '../store/graphStore'
import { GraphEditorHeader } from '../components/graph/GraphEditorHeader'
import { makeMockGraphToolbar } from '../testFixtures/graphToolbar'

/** Undo/redo câblés sur le vrai store, ce que les tests de l'en-tête exercent. */
export function makeMockToolbar(
  overrides: Partial<UseGraphToolbarReturn> = {},
): UseGraphToolbarReturn {
  return makeMockGraphToolbar({
    undo: () => useGraphStore.getState().undo(),
    redo: () => useGraphStore.getState().redo(),
    ...overrides,
  })
}

export function signInAs(role: 'writer' | 'guest') {
  useAuthStore.setState({ isAuthenticated: true, user: { id: role, username: role, role, is_active: true } })
}

/**
 * Rend l'en-tête, pour un auteur sauf `signInAs('guest')` avant, et l'emplacement de la barre de vue
 * où il pose ses commandes (`slot`, retiré à la fin du test). `barWidth` : largeur de cette barre.
 */
export function renderGraphEditorHeader(
  options: Partial<ComponentProps<typeof GraphEditorHeader>> = {},
  barWidth = 1400,
) {
  if (!useAuthStore.getState().user) signInAs('writer')
  const bar = document.body.appendChild(document.createElement('div'))
  Object.defineProperty(bar, 'clientWidth', { value: barWidth })
  const slot = bar.appendChild(document.createElement('div'))
  onTestFinished(() => {
    bar.remove()
    useAuthStore.setState({ isAuthenticated: false, user: null })
  })
  const utils = render(
    createElement(GraphEditorHeader, {
      toolbar: makeMockToolbar(),
      hasActiveDialogue: true,
      onBatchTagApply: () => {},
      handleBatchValidateSelection: () => {},
      handleBatchGenerateSelection: () => {},
      isBatchGenerating: false,
      handleBatchDeleteSelection: () => {},
      canEditGraph: true,
      onOpenPlayView: () => {},
      viewBarSlot: slot,
      crumbSlot: null,
      canvasHidden: false,
      revealCanvas: () => {},
      ...options,
    }),
  )
  return { ...utils, slot }
}
