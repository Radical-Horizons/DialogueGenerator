import type { GraphState } from '../store/types/graphState'
import type { DialogueFlagBinding } from '../types/dialogueFlags'
import { applyBindingsToDocument } from './dialogueFlagBindings'
import { buildLayoutFromNodes, graphToDocument } from './documentToGraph'
import { mergeIntentionalCycleIdsIntoLayout } from './layoutIntentionalCycles'
import type { SceneSheet } from './sceneSheet'
import { mergeLayoutWithNodePositions } from './syncDocLayout'

export function unityNodesFromGraph(state: GraphState): Array<{ id?: string }> {
  const doc = graphToDocument(state.nodes, state.edges) as {
    nodes?: Array<{ id?: string }>
  }
  return doc.nodes ?? []
}

/** Contenu qu'un enregistrement envoie : le PUT et le journal local partent de cette seule fonction. */
export interface SavePayload {
  /** Document du PUT, sans la fiche (portée à part, seulement si elle a changé ici). */
  document: Record<string, unknown>
  scene: SceneSheet | null
  /** Layout de travail ; le PUT en envoie `toPersistedLayout`. */
  layout: Record<string, unknown>
  flagBindings: DialogueFlagBinding[]
}

/** Layout de travail tel qu'un enregistrement l'envoie : positions du graphe et cycles voulus. */
export function layoutToSave(state: GraphState): Record<string, unknown> {
  return mergeIntentionalCycleIdsIntoLayout(
    mergeLayoutWithNodePositions(state.layout ?? buildLayoutFromNodes(state.nodes), state.nodes),
    state.intentionalCycles,
  )
}

export function buildSavePayload(state: GraphState): SavePayload {
  const document = graphToDocument(state.nodes, state.edges) as unknown as Record<string, unknown>
  // Le graphe ne porte pas le titre (Éditer, fiche de scène) mais ne doit pas l'effacer.
  const documentTitle = (state.document as Record<string, unknown> | null)?.title
  if (typeof documentTitle === 'string' && documentTitle.trim()) document.title = documentTitle
  const flagBindings = state.dialogueFlagBindings ?? []
  applyBindingsToDocument(document, flagBindings)
  return { document, scene: state.scene, layout: layoutToSave(state), flagBindings }
}
