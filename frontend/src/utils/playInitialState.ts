/**
 * État de départ d'une partie de la vue Jouer : flags du dialogue à leur valeur initiale, flags
 * et réputations lus dans le graphe à zéro.
 */
import type { Node } from 'reactflow'
import type { VisibilityEvalState } from '../types/visibilityConditions'
import { collectKeysFromGraphNodes } from './collectPreviewKeys'

export function buildInitialEvalState(
  bindings: Array<{ flagId: string; initialValue: boolean | number | string }>,
  nodes: Node[],
): VisibilityEvalState {
  const flags: VisibilityEvalState['flags'] = {}
  for (const b of bindings) {
    flags[b.flagId] = b.initialValue
  }
  const { flagIds, reputationKeys } = collectKeysFromGraphNodes(nodes)
  for (const fid of flagIds) {
    if (flags[fid] === undefined) flags[fid] = false
  }
  const reputation: VisibilityEvalState['reputation'] = {}
  for (const key of reputationKeys) {
    reputation[key] = 0
  }
  return { flags, reputation }
}
