/**
 * Helper pour unifier les mutations du graphe dans les slices.
 *
 * Encapsule le pattern récurrent :
 *   1. _pushUndoSnapshot()
 *   2. mutation → nouveau state partiel { nodes, edges, ... }
 *   3. syncDocAndLayout(), sauf si la mutation a déjà édité le document (`skipSyncDoc`)
 *   4. markDirty()
 *
 * Usage dans un slice :
 *   runGraphTransaction(get, set, (state) => ({ nodes: newNodes, edges: newEdges }))
 */
import type { Node, Edge } from 'reactflow'
import type { GraphState } from '../types/graphState'
import { syncDocAndLayout } from '../../utils/syncDocLayout'
import { isSceneReadOnly } from './sceneAccess'

interface TransactionResult {
  nodes?: Node[]
  edges?: Edge[]
  [key: string]: unknown
}

interface TransactionOptions {
  skipUndo?: boolean
  skipMarkDirty?: boolean
  skipSyncDoc?: boolean
}

type GetFn = () => GraphState
type SetFn = (partial: Partial<GraphState>) => void

export function runGraphTransaction(
  get: GetFn,
  set: SetFn,
  mutate: (state: GraphState) => TransactionResult,
  options?: TransactionOptions,
): void {
  // Second filet : l'écran rend déjà ces gestes inactifs ; ici, rien ne changerait qu'en mémoire.
  if (isSceneReadOnly(get())) return
  if (!options?.skipUndo) {
    get()._pushUndoSnapshot()
  }

  const state = get()
  const patch = mutate(state)

  const nodes = (patch.nodes ?? state.nodes) as Node[]
  const edges = (patch.edges ?? state.edges) as Edge[]

  set({
    ...patch,
    nodes,
    edges,
    ...(options?.skipSyncDoc ? {} : syncDocAndLayout(nodes, edges, state.layout, state.document)),
  })

  if (!options?.skipMarkDirty) {
    get().markDirty()
  }
}
