/**
 * Store Zustand pour la gestion de l'état du graphe de dialogues.
 * Orchestre les slices : node, edge, persistence, generation, layout, ui.
 *
 * API publique inchangée — tous les consumers (`useGraphStore`) fonctionnent sans modification.
 */
import { create } from 'zustand'

// Re-exports pour la compatibilité descendante avec les imports existants
export type { GraphState } from './types/graphState'
export { initialState } from './types/graphState'

import type { GraphState } from './types/graphState'
import { initialState } from './types/graphState'

import { createNodeSlice } from './slices/nodeSlice'
import { createEdgeSlice } from './slices/edgeSlice'
import { createUndoSlice } from './slices/undoSlice'
import { createPersistenceSlice } from './slices/persistenceSlice'
import { createGenerationSlice } from './slices/generationSlice'
import { createPendingReplySlice } from './slices/pendingReplySlice'
import { createLayoutSlice } from './slices/layoutSlice'
import { createUISlice } from './slices/uiSlice'
import { createDialogueFlagsSlice } from './slices/dialogueFlagsSlice'
import { createSceneSlice } from './slices/sceneSlice'
import { installGraphJournalWriter } from './graphJournalWriter'
import { installSceneDiagnostics } from './sceneDiagnosticsStore'

export const useGraphStore = create<GraphState>()((...args) => ({
  ...initialState,
  ...createNodeSlice(...args),
  ...createEdgeSlice(...args),
  ...createUndoSlice(...args),
  ...createPersistenceSlice(...args),
  ...createGenerationSlice(...args),
  ...createPendingReplySlice(...args),
  ...createLayoutSlice(...args),
  ...createDialogueFlagsSlice(...args),
  ...createSceneSlice(...args),
  ...createUISlice(...args),
}))

// Toute saisie non acquittée est copiée au journal local avant le réseau (story 20.27 lot B).
installGraphJournalWriter(useGraphStore)
// Diagnostics de la scène, recalculés 300 ms après la dernière modification (story 20.14).
installSceneDiagnostics(useGraphStore)

/** Exposé en dev pour E2E Playwright (diagnostic persistance / documentId). */
declare global {
  interface Window {
    __graphStoreE2E?: typeof useGraphStore
  }
}

if (import.meta.env.DEV && typeof window !== 'undefined') {
  window.__graphStoreE2E = useGraphStore
}
