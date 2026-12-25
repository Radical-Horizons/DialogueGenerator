import type { GraphState } from '../store/types/graphState'
import type { SceneVersionContent } from '../types/sceneVersions'
import { cloneJson } from './cloneJson'
import { parseBindingsFromDocument } from './dialogueFlagBindings'
import { buildSavePayload } from './graphSavePayload'
import { readIntentionalCycleIdsFromLayout } from './layoutIntentionalCycles'
import { parseSceneSheet } from './sceneSheet'
import type { ComparableScene } from './sceneVersionDiff'
import { projectStoredDialogue } from './storedDialogueProjection'

const layoutPositionsOf = (layout: Record<string, unknown>) =>
  (layout.nodes ?? {}) as Record<string, { x: number; y: number }>

/** Scène ouverte, telle qu'elle s'enregistrerait. */
export function comparableScene(state: GraphState): ComparableScene {
  const payload = buildSavePayload(state)
  return {
    document: payload.document,
    scene: payload.scene as Record<string, unknown> | null,
    positions: layoutPositionsOf(payload.layout),
    intentionalCycles: state.intentionalCycles,
  }
}

/** Version (10.5) passée par la même conversion que la scène ouverte, sans toucher au store. */
export function comparableVersion(version: SceneVersionContent, state: GraphState): ComparableScene {
  const document = cloneJson(version.document)
  const projected = projectStoredDialogue(document, cloneJson(version.layout ?? {}), state.layoutSpacingMode)
  const intentionalCycles = readIntentionalCycleIdsFromLayout(projected.layout)
  const comparable = comparableScene({
    ...state,
    nodes: projected.nodes,
    edges: projected.edges,
    document,
    layout: projected.layout,
    scene: parseSceneSheet(cloneJson(version.scene)),
    dialogueFlagBindings: parseBindingsFromDocument(document),
    intentionalCycles,
  })
  // Une position calculée au chargement n'est pas une position que l'auteur a bougée.
  return { ...comparable, positions: projected.layoutPositions?.nodes ?? {} }
}
