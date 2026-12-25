/**
 * Fixtures partagées pour les tests GraphEditorHeader (Story 17.11).
 */
import { createElement, type ComponentProps } from 'react'
import { render } from '@testing-library/react'
import { onTestFinished } from 'vitest'
import type { UseGraphToolbarReturn } from '../hooks/useGraphToolbar'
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

/**
 * Rend l'en-tête et l'emplacement de la barre de vue où il pose ↶ ↷ et Actions ▾ (`slot`, retiré
 * à la fin du test).
 */
export function renderGraphEditorHeader(
  options: Partial<ComponentProps<typeof GraphEditorHeader>> = {},
) {
  const slot = document.createElement('div')
  document.body.appendChild(slot)
  onTestFinished(() => slot.remove())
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
      canOpenGraphActions: true,
      onOpenPlayView: () => {},
      viewBarSlot: slot,
      canvasHidden: false,
      revealCanvas: () => {},
      ...options,
    }),
  )
  return { ...utils, slot }
}
