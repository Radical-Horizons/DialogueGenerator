/**
 * Lien d'une réplique vers une autre : relier et délier, un seul geste pour le Script, la carte et le
 * fil sélectionné du graphe. Une étape d'annulation ; délier pose le toast « Annuler ».
 */
import type { Edge, Node } from 'reactflow'
import { useGraphStore } from '../../../store/graphStore'
import { showUndoToast } from '../../../hooks/useNodeRemovalToast'
import { parseChoicePort } from '../../../utils/choiceHandleIndex'
import { choiceHasNonemptyTest, isOpenTarget, type SlotChoice } from '../../../utils/graphChoiceLabels'
import { isConnectionAllowed } from '../../../utils/graphConnectionRules'
import { TEST_RESULT_EDGE_CONFIG, type TestOutcomeHandle } from '../../../utils/graphEdgeBuilders'
import { choiceKeyOf } from '../../../utils/stableChoiceId'

export interface ResponseLink {
  nodeId: string
  /** `null` : la suite d'une réplique sans réponse. */
  choiceKey: string | null
  /** Issue du test de la réponse ; absente : la réponse entière, ou la suite. */
  outcome?: TestOutcomeHandle
}

type LinkSource = { nextNode?: unknown; choices?: unknown }

const choicesOf = (source: LinkSource | undefined): SlotChoice[] =>
  Array.isArray(source?.choices) ? (source.choices as SlotChoice[]) : []

const choiceIndexOf = (source: LinkSource | undefined, choiceKey: string): number =>
  choicesOf(source).findIndex((choice, index) => choiceKeyOf(choice, index) === choiceKey)

const fieldOf = (link: ResponseLink) =>
  link.choiceKey === null
    ? 'nextNode'
    : (TEST_RESULT_EDGE_CONFIG.find(({ handleId }) => handleId === link.outcome)?.field ?? 'targetNode')

/** Id de la réplique reliée (même absente du graphe), ou `null` si la suite est à écrire. */
export function linkTargetOf(source: LinkSource | undefined, link: ResponseLink): string | null {
  const field = fieldOf(link)
  const target =
    field === 'nextNode'
      ? source?.nextNode
      : link.choiceKey === null
        ? undefined
        : choicesOf(source)[choiceIndexOf(source, link.choiceKey)]?.[field]
  return typeof target === 'string' && !isOpenTarget(target) ? target : null
}

/** Relie, en remplaçant l'ancienne suite ; faux si rien n'a changé. */
export function linkResponse(link: ResponseLink, targetId: string): boolean {
  const { nodes, connectNodes, linkTestOutcome } = useGraphStore.getState()
  const source = nodes.find((node) => node.id === link.nodeId)?.data as LinkSource | undefined
  if (!source || linkTargetOf(source, link) === targetId || !isConnectionAllowed(link.nodeId, targetId)) return false
  if (link.choiceKey === null) {
    if (choicesOf(source).length > 0) return false
    connectNodes(link.nodeId, targetId, undefined, 'nextNode')
    return true
  }
  // Le rang se lit au moment du geste : une réponse a pu être ajoutée ou retirée depuis.
  const index = choiceIndexOf(source, link.choiceKey)
  if (index < 0 || choiceHasNonemptyTest(choicesOf(source)[index]) !== (link.outcome !== undefined)) return false
  if (link.outcome) linkTestOutcome(link.nodeId, index, link.outcome, targetId)
  else connectNodes(link.nodeId, targetId, index, 'choice')
  return true
}

/** Délie : la suite redevient à écrire, la réplique visée reste ; faux s'il n'y avait pas de lien. */
export function unlinkResponse(link: ResponseLink): boolean {
  if (!useGraphStore.getState().unlinkChoiceTarget(link.nodeId, link.choiceKey, fieldOf(link))) return false
  showUndoToast(link.choiceKey === null ? 'Suite déliée' : link.outcome ? 'Issue déliée' : 'Réponse déliée')
  return true
}

/** Lien que montre un fil des cartes ; `null` pour un fil qui n'en désigne aucun. */
export function responseLinkOfEdge(edge: Pick<Edge, 'source' | 'sourceHandle'>, nodes: Node[]): ResponseLink | null {
  const source = nodes.find((node) => node.id === edge.source)
  if (source?.type !== 'dialogueNode') return null
  const choices = choicesOf(source.data)
  if (!edge.sourceHandle) return choices.length === 0 ? { nodeId: edge.source, choiceKey: null } : null
  const port = parseChoicePort(edge.source, edge.sourceHandle, nodes)
  const choice = port && choices[port.choiceIndex]
  return choice
    ? { nodeId: edge.source, choiceKey: choiceKeyOf(choice, port.choiceIndex), outcome: port.outcome }
    : null
}
