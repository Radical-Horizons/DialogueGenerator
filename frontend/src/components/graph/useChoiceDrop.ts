import { useCallback, useState } from 'react'
import type { Node as ReactFlowNode } from 'reactflow'
import { useGraphStore } from '../../store/graphStore'
import { resolveTargetIndex } from '../../store/writeSlot/targets'
import { outcomePortId, parseChoicePort } from '../../utils/choiceHandleIndex'
import { choiceHasNonemptyTest, isOpenTarget, type SlotChoice } from '../../utils/graphChoiceLabels'
import {
  stableChoiceEdgeId,
  TEST_RESULT_EDGE_CONFIG,
  type TestOutcomeHandle,
} from '../../utils/graphEdgeBuilders'
import { choiceKeyOf } from '../../utils/stableChoiceId'
import { isOutcomeWritten, withoutAbsentOutcomes } from '../../utils/textCardGraph'
import { responseLinkOfEdge } from '../scene/links/responseLink'
import { openCardWriteSlot } from '../scene/slot/slotModel'
import { enterTextCard } from './enterTextCard'

interface DroppedPort {
  sourceNodeId: string
  sourceHandleId: string
}

type StoredChoice = SlotChoice & { choiceId?: string }

const choiceOfNode = (nodeId: string, choiceIndex: number): StoredChoice | undefined =>
  (useGraphStore.getState().nodes.find((node) => node.id === nodeId)?.data?.choices as StoredChoice[] | undefined)?.[
    choiceIndex
  ]

/** Réponse telle que sa carte la montre : une issue vers une carte disparue y est vide. */
function shownChoice(nodeId: string, choiceIndex: number): SlotChoice | undefined {
  const { nodes } = useGraphStore.getState()
  const node = nodes.find((candidate) => candidate.id === nodeId)
  if (!node) return undefined
  const shown = withoutAbsentOutcomes(node, new Set(nodes.map((candidate) => candidate.id)))
  return (shown.data?.choices as SlotChoice[] | undefined)?.[choiceIndex]
}

/**
 * Lien tiré d'une réponse : lâché dans le vide, une fenêtre propose la suite (carte vide, générer,
 * relier) ; tiré du port d'une réponse testée entière, une autre demande d'abord quelle issue.
 */
export function useChoiceDrop(nodes: ReactFlowNode[]) {
  const [dropped, setDropped] = useState<(DroppedPort & { position: { x: number; y: number } }) | null>(null)
  const [outcomeRequest, setOutcomeRequest] = useState<{
    sourceNodeId: string
    choiceIndex: number
    target: { nodeId: string } | { position: { x: number; y: number } }
  } | null>(null)

  const onChoiceDropOnPane = useCallback((position: { x: number; y: number }, pending: DroppedPort) => {
    const port = parseChoicePort(pending.sourceNodeId, pending.sourceHandleId, useGraphStore.getState().nodes)
    const choice = port && choiceOfNode(pending.sourceNodeId, port.choiceIndex)
    if (port && !port.outcome && choice && choiceHasNonemptyTest(choice)) {
      setOutcomeRequest({ sourceNodeId: pending.sourceNodeId, choiceIndex: port.choiceIndex, target: { position } })
      return
    }
    setDropped({ ...pending, position })
  }, [])
  const onOutcomeNeeded = useCallback(
    (pending: { sourceNodeId: string; choiceIndex: number }, nodeId: string) =>
      setOutcomeRequest({ ...pending, target: { nodeId } }),
    []
  )
  const closeChoiceDrop = useCallback(() => {
    setDropped(null)
    setOutcomeRequest(null)
  }, [])

  const port = dropped ? parseChoicePort(dropped.sourceNodeId, dropped.sourceHandleId, nodes) : undefined
  const choiceIndex = port?.choiceIndex
  const outcome = port?.outcome
  const outcomeConfig = TEST_RESULT_EDGE_CONFIG.find(({ handleId }) => handleId === outcome)

  const onCreateEmpty = () => {
    if (!dropped || choiceIndex === undefined) return
    const state = useGraphStore.getState()
    const choice = choiceOfNode(dropped.sourceNodeId, choiceIndex)
    const edgeId = stableChoiceEdgeId(dropped.sourceNodeId, choice?.choiceId ?? `__idx_${choiceIndex}`)
    const node = state.createEmptyNode(dropped.position)
    state.runAsSingleUndoStep(() => {
      if (outcome) {
        state.addNode(node)
        state.linkTestOutcome(dropped.sourceNodeId, choiceIndex, outcome, node.id)
        return
      }
      if (choice?.targetNode && choice.targetNode !== 'END' && state.edges.some((e) => e.id === edgeId)) {
        state.disconnectNodes(edgeId)
      }
      state.addNode(node)
      state.connectNodes(dropped.sourceNodeId, node.id, choiceIndex, 'choice', dropped.sourceHandleId)
    })
    enterTextCard(node.id, true)
    setDropped(null)
  }

  // Le port d'une réponse ouverte n'a pas de « À ÉCRIRE » au palier « écrire » (board `Graphe`) :
  // cette fenêtre est le geste qui y mène à l'emplacement (story 20.11 lot B).
  const onGenerate = () => {
    if (!dropped || choiceIndex === undefined) return
    setDropped(null)
    openCardWriteSlot(dropped.sourceNodeId, choiceIndex, outcome ?? null)
  }

  /**
   * Un port d'issue n'écrit que cette issue (story 20.8 lot B). Issue déjà écrite ou réponse déjà
   * reliée : rien à générer, le texte payé n'aurait pas de place.
   */
  const generateLabel = () => {
    if (!dropped || !port) return undefined
    if (!outcomeConfig) {
      const key = choiceKeyOf(choiceOfNode(dropped.sourceNodeId, port.choiceIndex), port.choiceIndex)
      return resolveTargetIndex(useGraphStore.getState().nodes, dropped.sourceNodeId, key, null) === undefined ? null : undefined
    }
    const target = shownChoice(dropped.sourceNodeId, port.choiceIndex)?.[outcomeConfig.field]
    return isOpenTarget(target) ? `Générer l’issue ${outcomeConfig.label} (IA)…` : null
  }

  const requestedChoice = outcomeRequest
    ? shownChoice(outcomeRequest.sourceNodeId, outcomeRequest.choiceIndex)
    : undefined

  const onPick = (picked: TestOutcomeHandle) => {
    if (!outcomeRequest) return
    const { sourceNodeId, choiceIndex: requestedIndex, target } = outcomeRequest
    setOutcomeRequest(null)
    if ('nodeId' in target) {
      useGraphStore.getState().linkTestOutcome(sourceNodeId, requestedIndex, picked, target.nodeId)
      return
    }
    const choice = choiceOfNode(sourceNodeId, requestedIndex)
    if (!choice) return
    setDropped({
      sourceNodeId,
      sourceHandleId: outcomePortId(choiceKeyOf(choice, requestedIndex), picked),
      position: target.position,
    })
  }

  return {
    onChoiceDropOnPane,
    onOutcomeNeeded,
    closeChoiceDrop,
    dropDialog: {
      isOpen: dropped !== null && choiceIndex !== undefined,
      onClose: () => setDropped(null),
      onCreateEmpty,
      onGenerate,
      link: dropped
        ? responseLinkOfEdge({ source: dropped.sourceNodeId, sourceHandle: dropped.sourceHandleId }, nodes)
        : null,
      generateLabel: generateLabel(),
    },
    outcomeDialog: {
      isOpen: outcomeRequest !== null && requestedChoice !== undefined,
      writtenOutcomes: TEST_RESULT_EDGE_CONFIG.filter(({ field }) =>
        isOutcomeWritten(requestedChoice?.[field])
      ).map(({ handleId }) => handleId),
      onPick,
      onClose: () => setOutcomeRequest(null),
    },
  }
}
