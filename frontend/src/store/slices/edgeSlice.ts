/**
 * Slice edges du store graphe : connectNodes, disconnectNodes.
 */
import type { StateCreator } from 'zustand'
import type { Edge } from 'reactflow'
import type { GraphState } from '../types/graphState'
import type { Choice } from '../../schemas/nodeEditorSchema'
import {
  getParentChoiceForTestNode,
  syncTestNodeFromChoice,
  TEST_HANDLE_TO_CHOICE_FIELD,
} from '../../utils/testNodeSync'
import {
  buildChoiceEdge,
  edgeStrokeFromSource,
  stableChoiceEdgeId,
  truncateChoiceLabel,
} from '../../utils/graphEdgeBuilders'
import { runGraphTransaction } from '../utils/runGraphTransaction'
import { graphDevWarn } from '../../utils/graphDevLog'
import { isConnectionAllowed } from '../../utils/graphConnectionRules'
import { choiceHasNonemptyTest } from '../../utils/graphChoiceLabels'
import { testBarIdOf } from '../../utils/textCardGraph'
import { choiceKeyOf } from '../../utils/stableChoiceId'
import type { DiagnosticLinkField } from '../../utils/sceneDiagnostics'
import { editChoiceList } from './nodeSlice'

function withoutIntendedEnd<T extends object>(choice: T): T {
  if (!('intendedEnd' in choice)) return choice
  const { intendedEnd: _end, ...rest } = choice as T & { intendedEnd?: unknown }
  void _end
  return rest as T
}

export type EdgeSlice = Pick<
  GraphState,
  'connectNodes' | 'linkTestOutcome' | 'unlinkChoiceTarget' | 'disconnectNodes' | 'updateChoiceEdgeLabel' | 'normalizeEdgeColors'
>

export const createEdgeSlice: StateCreator<GraphState, [], [], EdgeSlice> = (set, get) => ({
  connectNodes: (
    sourceId: string,
    targetId: string,
    rawChoiceIndex?: number | null,
    connectionType: string = 'default',
    sourceHandle?: string,
    txOptions?: { skipUndo?: boolean; skipMarkDirty?: boolean }
  ) => {
    // L'API sérialise l'absence de choix en `null` : seul un entier désigne un choix.
    // Vécu le 2026-11-19 : « Générer la suite » d'une feuille posait une arête de choix
    // fantôme (`choice:__idx_null`) au lieu de `nextNode`, et le nœud restait orphelin.
    const choiceIndex = typeof rawChoiceIndex === 'number' ? rawChoiceIndex : undefined
    if (!isConnectionAllowed(sourceId, targetId)) {
      graphDevWarn('[Graph] Ignoring connection of a node to itself', { sourceId, targetId })
      return
    }

    let actualSourceHandle = sourceHandle
    if (!actualSourceHandle && connectionType.startsWith('test-')) {
      actualSourceHandle = connectionType.replace('test-', '')
    }
    if (!actualSourceHandle && ['critical-failure', 'failure', 'success', 'critical-success'].includes(connectionType)) {
      actualSourceHandle = connectionType
    }

    const isChoiceConnection = choiceIndex !== undefined && !actualSourceHandle
    if (connectionType === 'choice' && !isChoiceConnection && !actualSourceHandle) {
      graphDevWarn('[Graph] Ignoring ambiguous choice connection without choiceIndex', {
        sourceId,
        targetId,
      })
      return
    }

    const preState = get()
    const sourceNodeForChoice = isChoiceConnection
      ? preState.nodes.find((n) => n.id === sourceId)
      : null
    const choiceAt = sourceNodeForChoice?.data?.choices?.[
      choiceIndex != null ? choiceIndex : 0
    ] as (Choice & { choiceId?: string }) | undefined
    const choiceText = choiceAt?.text
    const choiceId = choiceAt?.choiceId
    const choiceStableId = choiceId ?? (choiceIndex !== undefined ? `__idx_${choiceIndex}` : 'unknown')

    const edgeId = isChoiceConnection
      ? stableChoiceEdgeId(sourceId, choiceStableId)
      : actualSourceHandle
      ? `${sourceId}-${actualSourceHandle}-${targetId}`
      : choiceIndex !== undefined
      ? `${sourceId}-choice${choiceIndex}->${targetId}`
      : `${sourceId}->${targetId}`

    const existingEdgeIndex = preState.edges.findIndex((e) => e.id === edgeId)
    if (existingEdgeIndex !== -1 && !isChoiceConnection) {
      return
    }

    runGraphTransaction(
      get,
      set,
      (state) => {
      const strokeColor = edgeStrokeFromSource({
        sourceHandle: actualSourceHandle,
        connectionType,
      })
      const newEdge: Edge = isChoiceConnection
        ? buildChoiceEdge({
            sourceId,
            targetId,
            choiceIndex: choiceIndex!,
            choiceText,
            choiceId,
          })
        : {
            id: edgeId,
            source: sourceId,
            target: targetId,
            ...(actualSourceHandle && { sourceHandle: actualSourceHandle }),
            type: 'smoothstep',
            ...(connectionType === 'nextNode' ? { label: 'Suivant' } : {}),
            ...(strokeColor && { style: { stroke: strokeColor } }),
            data: { edgeType: connectionType, choiceIndex },
          }

      let newEdges: Edge[] =
        isChoiceConnection && existingEdgeIndex !== -1
          ? [...state.edges.filter((e) => e.id !== edgeId), newEdge]
          : [...state.edges, newEdge]

      let updatedNodes = [...state.nodes]
      const sourceNodeIndex = updatedNodes.findIndex((n) => n.id === sourceId)

      if (sourceNodeIndex !== -1) {
        const sourceNode = updatedNodes[sourceNodeIndex]

        if (
          actualSourceHandle &&
          ['critical-failure', 'failure', 'success', 'critical-success'].includes(actualSourceHandle)
        ) {
          const parent = getParentChoiceForTestNode(sourceId, state.nodes)
          if (parent && TEST_HANDLE_TO_CHOICE_FIELD[actualSourceHandle]) {
            const fieldName = TEST_HANDLE_TO_CHOICE_FIELD[actualSourceHandle]
            const updatedChoices = (parent.dialogueNode.data.choices as Choice[]).map(
              (choice, idx) =>
                idx === parent.choiceIndex ? { ...choice, [fieldName]: targetId } : choice
            )
            const updatedDialogueNode = {
              ...parent.dialogueNode,
              data: { ...parent.dialogueNode.data, choices: updatedChoices },
            }
            updatedNodes = updatedNodes.map((n) =>
              n.id === parent.dialogueNodeId ? updatedDialogueNode : n
            )

            const updatedChoice = updatedChoices[parent.choiceIndex]
            const syncResult = syncTestNodeFromChoice(
              updatedChoice,
              parent.choiceIndex,
              parent.dialogueNodeId,
              updatedDialogueNode,
              sourceNode,
              newEdges,
              updatedNodes,
              updatedChoices
            )

            if (syncResult.testNode) {
              updatedNodes = updatedNodes.map((n) =>
                n.id === sourceId ? syncResult.testNode! : n
              )
            }
            newEdges = syncResult.edges
          } else {
            const fieldMapping: Record<string, string> = {
              'critical-failure': 'criticalFailureNode',
              failure: 'failureNode',
              success: 'successNode',
              'critical-success': 'criticalSuccessNode',
            }
            const fieldName = fieldMapping[actualSourceHandle]
            if (fieldName) {
              updatedNodes[sourceNodeIndex] = {
                ...sourceNode,
                data: { ...sourceNode.data, [fieldName]: targetId },
              }
            }
          }
        } else if (choiceIndex !== undefined) {
          if (sourceNode.data?.choices && sourceNode.data.choices[choiceIndex]) {
            const choice = sourceNode.data.choices[choiceIndex] as Choice
            const isTargetTestBar = targetId.startsWith('test-node-')
            const choiceHasTest = choiceHasNonemptyTest(choice)

            if (!isTargetTestBar && !choiceHasTest) {
              // Relier la réponse retire sa fin voulue (story 20.8 lot B) : elle a une suite.
              const newChoices = (sourceNode.data.choices as Choice[]).map((c, idx) =>
                idx === choiceIndex ? withoutIntendedEnd({ ...c, targetNode: targetId }) : c
              )
              updatedNodes[sourceNodeIndex] = {
                ...sourceNode,
                data: { ...sourceNode.data, choices: newChoices },
              }
            }
          }
        } else if (connectionType === 'nextNode') {
          // Un nœud n'a qu'une suite : l'ancienne arête partirait sinon vers un nœud
          // que le document ne référence plus.
          const previousNext = sourceNode.data?.nextNode as string | undefined
          if (previousNext && previousNext !== targetId) {
            newEdges = newEdges.filter(
              (e) => !(e.source === sourceId && e.target === previousNext && !e.sourceHandle)
            )
          }
          updatedNodes[sourceNodeIndex] = {
            ...sourceNode,
            data: { ...sourceNode.data, nextNode: targetId },
          }
        }
      }

      return {
        nodes: updatedNodes,
        edges: newEdges,
        dialogueMetadata: {
          ...state.dialogueMetadata,
          node_count: updatedNodes.length,
          edge_count: newEdges.length,
        },
      }
    },
      {
        skipUndo: txOptions?.skipUndo,
        skipMarkDirty: txOptions?.skipMarkDirty,
      },
    )
  },

  unlinkChoiceTarget: (nodeId, choiceKey, rawFields) => {
    // Une cible absente n'a pas d'arête : on vide le champ du document, pas une arête du canvas.
    const fields: readonly DiagnosticLinkField[] = typeof rawFields === 'string' ? [rawFields] : rawFields
    const state = get()
    const node = state.nodes.find((n) => n.id === nodeId)
    if (!node || node.type !== 'dialogueNode' || fields.length === 0) return false
    let changed = false
    const clear = (holder: Record<string, unknown>, field: DiagnosticLinkField) => {
      if (field === 'targetNode') {
        if (holder.targetNode === undefined || holder.targetNode === null || holder.targetNode === 'END') return
        // Comme une réponse sans suite : `END`, la réponse redevient « SUITE À ÉCRIRE ».
        holder.targetNode = 'END'
        changed = true
        return
      }
      if (holder[field] === undefined) return
      delete holder[field]
      changed = true
    }
    const patch = editChoiceList(node, state, (holder) => {
      if (choiceKey === null) {
        for (const field of fields) if (field === 'nextNode') clear(holder, field)
        return
      }
      const list = Array.isArray(holder.choices) ? (holder.choices as Record<string, unknown>[]) : []
      holder.choices = list.map((choice, index) => {
        if (choiceKeyOf(choice, index) !== choiceKey) return choice
        const next = { ...choice }
        for (const field of fields) if (field !== 'nextNode') clear(next, field)
        return next
      })
    })
    if (!patch || !changed) return false
    runGraphTransaction(get, set, () => patch, { skipSyncDoc: true })
    return true
  },

  linkTestOutcome: (cardId, choiceIndex, outcome, targetId) => {
    const state = get()
    const choice = (state.nodes.find((n) => n.id === cardId)?.data?.choices as Choice[] | undefined)?.[choiceIndex]
    if (!choice || choice[TEST_HANDLE_TO_CHOICE_FIELD[outcome] as keyof Choice] === targetId) return
    if (!isConnectionAllowed(cardId, targetId)) return
    const barId = testBarIdOf(cardId, choiceIndex)
    state.runAsSingleUndoStep(() => {
      // Une issue n'a qu'une suite : sans cela, l'ancien lien resterait dans le graphe historique.
      state.edges
        .filter((e) => e.source === barId && e.sourceHandle === outcome)
        .forEach((e) => get().disconnectNodes(e.id))
      get().connectNodes(barId, targetId, undefined, `test-${outcome}`, outcome)
    })
  },

  disconnectNodes: (edgeId: string, skipMarkDirty?: boolean) => {
    const preState = get()
    const edge = preState.edges.find((e) => e.id === edgeId)
    if (!edge) return

    runGraphTransaction(get, set, (state) => {
      if (
        edge.sourceHandle &&
        (edge.source.startsWith('test-node-') || edge.source.startsWith('test:'))
      ) {
        const parent = getParentChoiceForTestNode(edge.source, state.nodes)
        if (parent && TEST_HANDLE_TO_CHOICE_FIELD[edge.sourceHandle]) {
          const fieldName = TEST_HANDLE_TO_CHOICE_FIELD[edge.sourceHandle]
          const updatedChoices = (parent.dialogueNode.data.choices as Choice[]).map(
            (choice, idx) => {
              if (idx === parent.choiceIndex) {
                const choiceWithIndex = choice as Choice & Record<string, unknown>
                const { [fieldName]: _removed, ...rest } = choiceWithIndex
                void _removed
                return rest as Choice
              }
              return choice
            }
          )

          const updatedDialogueNode = {
            ...parent.dialogueNode,
            data: { ...parent.dialogueNode.data, choices: updatedChoices },
          }
          let updatedNodes = state.nodes.map((n) =>
            n.id === parent.dialogueNodeId ? updatedDialogueNode : n
          )
          const newEdges = state.edges.filter((e) => e.id !== edgeId)

          const updatedChoice = updatedChoices[parent.choiceIndex]
          if (!updatedChoice) {
            return {
              nodes: updatedNodes,
              edges: newEdges,
              dialogueMetadata: {
                ...state.dialogueMetadata,
                node_count: updatedNodes.length,
                edge_count: newEdges.length,
              },
            }
          }

          const testNode = updatedNodes.find((n) => n.id === edge.source)
          const syncResult = syncTestNodeFromChoice(
            updatedChoice,
            parent.choiceIndex,
            parent.dialogueNodeId,
            updatedDialogueNode,
            testNode || null,
            newEdges,
            updatedNodes,
            updatedChoices
          )

          if (syncResult.testNode) {
            updatedNodes = updatedNodes.map((n) =>
              n.id === edge.source ? syncResult.testNode! : n
            )
          }

          return {
            nodes: updatedNodes,
            edges: syncResult.edges,
            dialogueMetadata: {
              ...state.dialogueMetadata,
              node_count: updatedNodes.length,
              edge_count: syncResult.edges.length,
            },
          }
        }
      }

      const newEdges = state.edges.filter((e) => e.id !== edgeId)
      let updatedNodes = state.nodes
      if (
        (edge.data as { edgeType?: string })?.edgeType === 'choice' &&
        typeof (edge.data as { choiceIndex?: number })?.choiceIndex === 'number'
      ) {
        const sourceId = edge.source
        const choiceIndex = (edge.data as { choiceIndex?: number }).choiceIndex!
        const sourceIdx = state.nodes.findIndex((n) => n.id === sourceId)
        if (sourceIdx !== -1) {
          const sourceNode = state.nodes[sourceIdx]
          const choices = (sourceNode.data?.choices ?? []) as Choice[]
          if (choiceIndex < choices.length) {
            const updatedChoices = choices.map((c, i) =>
              i === choiceIndex ? { ...c, targetNode: undefined } as Choice : c
            )
            updatedNodes = state.nodes.map((n) =>
              n.id === sourceId ? { ...n, data: { ...n.data, choices: updatedChoices } } : n
            )
          }
        }
      }

      const isNextEdge =
        edge?.label === 'Suivant' ||
        (edge?.data as { edgeType?: string } | undefined)?.edgeType === 'nextNode'
      if (isNextEdge && edge.source) {
        updatedNodes = updatedNodes.map((n) =>
          n.id === edge.source
            ? { ...n, data: { ...n.data, nextNode: '' } }
            : n
        )
      }

      return {
        nodes: updatedNodes,
        edges: newEdges,
        dialogueMetadata: {
          ...state.dialogueMetadata,
          node_count: updatedNodes.length,
          edge_count: newEdges.length,
        },
      }
    }, { skipMarkDirty: !!skipMarkDirty })
  },

  updateChoiceEdgeLabel: (edgeId: string, newText: string) => {
    const preState = get()
    const edge = preState.edges.find((e) => e.id === edgeId)
    if (!edge || (edge.data as { edgeType?: string })?.edgeType !== 'choice') return
    const sourceId = edge.source
    const choiceIndex = (edge.data as { choiceIndex?: number })?.choiceIndex
    if (choiceIndex == null) return
    const sourceNodeIndex = preState.nodes.findIndex((n) => n.id === sourceId)
    if (sourceNodeIndex === -1) return
    const choicesSnapshot = (preState.nodes[sourceNodeIndex].data?.choices ?? []) as Choice[]
    if (choiceIndex >= choicesSnapshot.length) return
    if (
      choicesSnapshot[choiceIndex].text === newText &&
      edge.label === truncateChoiceLabel(newText, choiceIndex)
    ) {
      return
    }

    runGraphTransaction(get, set, (state) => {
      const sourceIdx = state.nodes.findIndex((n) => n.id === sourceId)
      if (sourceIdx === -1) return {}
      const choices = (state.nodes[sourceIdx].data?.choices ?? []) as Choice[]
      if (choiceIndex >= choices.length) return {}
      const updatedChoices = choices.map((c, i) =>
        i === choiceIndex ? { ...c, text: newText } : c
      )
      const updatedNodes = state.nodes.map((n) =>
        n.id === sourceId
          ? { ...n, data: { ...n.data, choices: updatedChoices } }
          : n
      )
      const displayLabel = truncateChoiceLabel(newText, choiceIndex)
      const updatedEdges = state.edges.map((e) =>
        e.id === edgeId ? { ...e, label: displayLabel } : e
      )
      return {
        nodes: updatedNodes,
        edges: updatedEdges,
        dialogueMetadata: {
          ...state.dialogueMetadata,
          node_count: updatedNodes.length,
          edge_count: updatedEdges.length,
        },
      }
    })
  },

  normalizeEdgeColors: (opts?: { skipMarkDirty?: boolean }) => {
    const state = get()
    let changed = false
    const normalizedEdges = state.edges.map((edge) => {
      const derivedStroke = edgeStrokeFromSource({
        sourceHandle: edge.sourceHandle ?? undefined,
        connectionType: (edge.data as { edgeType?: string } | undefined)?.edgeType,
        edgeLabel: typeof edge.label === 'string' ? edge.label : undefined,
      })
      if (!derivedStroke) return edge
      const currentStroke = edge.style?.stroke
      if (currentStroke === derivedStroke) return edge
      changed = true
      return {
        ...edge,
        style: {
          ...edge.style,
          stroke: derivedStroke,
        },
      }
    })
    if (!changed) return false
    runGraphTransaction(
      get,
      set,
      (s) => ({
        edges: normalizedEdges,
        dialogueMetadata: {
          ...s.dialogueMetadata,
          edge_count: normalizedEdges.length,
        },
      }),
      { skipUndo: true, skipMarkDirty: !!opts?.skipMarkDirty }
    )
    return true
  },
})
