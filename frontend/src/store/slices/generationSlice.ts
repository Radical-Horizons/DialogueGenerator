/**
 * Slice génération IA du store graphe : generateFromNode, acceptNode, rejectNode, regenerateNode.
 */
import type { StateCreator } from 'zustand'
import type { Node } from 'reactflow'
import type { GraphState } from '../types/graphState'
import type { GenerateNodeRequest } from '../../types/graph'
import type { Choice } from '../../schemas/nodeEditorSchema'
import { runGraphTransaction } from '../utils/runGraphTransaction'
import {
  captureDialogueOrigin,
  isDialogueOpen,
  isOriginStillOpen,
  type DialogueOrigin,
} from '../utils/dialogueOrigin'
import { serializeDialogueNodesForApi } from '../../utils/dialoguePathContext'
import { composeSceneInstructions } from '../../utils/sceneSheet'
import { openSceneGeneration } from './sceneSlice'
import {
  currentGraphGenerationSettings,
  withCallMaxChoices,
} from '../../utils/graphGenerationSettings'
import { useLLMStore } from '../llmStore'
import { choiceHasNonemptyTest, isTestOutcomeName } from '../../utils/graphChoiceLabels'
import { resolveSceneAuthorProfile } from '../sceneProfileStore'
import * as graphAPI from '../../api/graph'
import { markNodeDeleted } from '../../api/llmUsage'
import { normalizeTestBars, normalizeTestBarsAfterLayout } from '../../utils/graphNormalizers'
import { TEST_RESULT_EDGE_CONFIG } from '../../utils/graphEdgeBuilders'
import { cardIdOf, withoutAbsentOutcomes } from '../../utils/textCardGraph'
import { isTextCardsWorkingLayout, syncDocAndLayout } from '../../utils/syncDocLayout'
import {
  estimateTextCardHeight,
  relayoutTextCards,
  textCardChildPosition,
  textCardsDirection,
} from '../../utils/textCardLayout'
import {
  childNodeTopLeftX,
  childNodeTopLeftY,
  GRAPH_DIALOGUE_NODE_WIDTH,
  graphParentNodeWidth,
  siblingBranchOffset,
} from '../../utils/graphNodeLayout'
import { calculateDagreLayout, getLayoutNodeHeight } from '../../utils/dagreLayout'
import {
  deriveAutoDisplayName,
  nodeHasStructuralDisplayName,
} from '../../utils/nodeTargetLabel'
import { useGenerationStore, getAppliedTemplateLogFields } from '../generationStore'
import { toGraphEdgePayloads, toGraphNodePayloads } from '../../utils/graphPayload'
import {
  rulesToDetectOptions,
  withAntiDropClause,
} from '../../utils/contextDroppingOverlay'
import type { ContextDroppingRules } from '../../types/graph'

function schedulePostGenerateContextDropDetect(
  nodes: GraphState['nodes'],
  edges: GraphState['edges'],
  overlay: ContextDroppingRules,
  contextSelections: Record<string, unknown>,
): void {
  void graphAPI
    .detectContextDropping({
      nodes: toGraphNodePayloads(nodes),
      edges: toGraphEdgePayloads(edges),
      context_selections: contextSelections,
      scene_instruction: '',
      options: rulesToDetectOptions(overlay),
    })
    .then((report) => {
      if (useGenerationStore.getState().contextDroppingRulesOverlay !== overlay) {
        return
      }
      if (report.case_count > 0) {
        useGenerationStore.getState().setContextDroppingWarning(
          report.summary || `${report.case_count} cas de context dropping détectés`,
        )
      }
    })
    .catch((detectError: unknown) => {
      console.warn('Post-detect context dropping ignoré:', detectError)
    })
}

/** Hash simple pour contexte GDD (Story 1.10 AC#5 - stockage). */
function simpleHash(s: string): string {
  let h = 0
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0
  return String(Math.abs(h))
}

/** API peut renvoyer from_node/to_node (noms Pydantic) au lieu de from/to (alias). */
function normalizedConn(conn: { from?: string; to?: string; from_node?: string; to_node?: string; via_choice_index?: number | null; connection_type: string }) {
  return {
    from: conn.from ?? conn.from_node ?? '',
    to: conn.to ?? conn.to_node ?? '',
    // Pydantic sérialise None en null : seul un entier désigne un choix.
    via_choice_index:
      typeof conn.via_choice_index === 'number' ? conn.via_choice_index : undefined,
    connection_type: conn.connection_type,
  }
}

function translateNodesToAnchor(
  nodes: Node[],
  anchorNodeId: string,
  anchorPosition: { x: number; y: number }
): Node[] {
  const anchor = nodes.find((node) => node.id === anchorNodeId)
  if (!anchor) return nodes

  const dx = anchorPosition.x - anchor.position.x
  const dy = anchorPosition.y - anchor.position.y
  if (dx === 0 && dy === 0) return nodes

  return nodes.map((node) => ({
    ...node,
    position: {
      x: node.position.x + dx,
      y: node.position.y + dy,
    },
  }))
}

interface PlannedConnection {
  sourceId: string
  targetId: string
  connectionType: string
  choiceIndex?: number
  sourceHandle?: string
}

function connectionIntentKey(connection: PlannedConnection): string {
  return [
    connection.sourceId,
    connection.targetId,
    connection.connectionType,
    connection.choiceIndex ?? '',
    connection.sourceHandle ?? '',
  ].join('|')
}

function appendConnectionIntent(
  intents: PlannedConnection[],
  seenKeys: Set<string>,
  connection: PlannedConnection
): void {
  const key = connectionIntentKey(connection)
  if (seenKeys.has(key)) return
  seenKeys.add(key)
  intents.push(connection)
}

/**
 * Normalise le contenu parent envoyé à l'API : retire "test" des choix quand il est vide,
 * pour éviter la branche "4 nœuds" côté backend après suppression du TestNode.
 */
function normalizeParentContentForGeneration(content: Record<string, unknown>): Record<string, unknown> {
  const choices = content.choices as Array<Record<string, unknown>> | undefined
  if (!Array.isArray(choices)) return content
  const normalizedChoices = choices.map((c) => {
    const test = c?.test
    if (test === '' || (typeof test === 'string' && !test.trim())) {
      const { test: _unused, ...rest } = c ?? {}
      void _unused
      return rest
    }
    return c
  })
  return { ...content, choices: normalizedChoices }
}

function staleResultMessage(action: string, origin: DialogueOrigin): string {
  return `Vous avez changé de dialogue : ${action} demandée dans « ${origin.label} » n’a pas été appliquée.`
}

async function showToast(message: string, type: 'warning' | 'error'): Promise<void> {
  const { toastManager } = await import('../../components/shared/Toast')
  toastManager.show(message, type, 8000)
}

/** Le drapeau appartient au graphe affiché : un autre dialogue ouvert gère le sien. */
function releaseGenerating(
  origin: DialogueOrigin,
  get: () => GraphState,
  set: (partial: Partial<GraphState>) => void,
): void {
  if (isDialogueOpen(origin, get())) set({ isGenerating: false })
}

/**
 * Contenu du parent tel que l'envoie une génération du graphe : issues vers des cartes absentes
 * retirées (cartes de la scène), barre de test enrichie de sa réplique, test vide retiré.
 * Synchrone : l'estimation de l'emplacement à écrire (story 20.11 lot B) envoie le même.
 */
export function generateNodeParentContent(
  state: Pick<GraphState, 'nodes' | 'layout'>,
  parentNode: Node,
): Record<string, unknown> {
  const parentNodeId = parentNode.id
  // Si on génère depuis un TestNode, enrichir le contenu avec les infos du DialogueNode parent
  let parentNodeContent = isTextCardsWorkingLayout(state.layout)
    ? withoutAbsentOutcomes(parentNode, new Set(state.nodes.map((n) => n.id))).data
    : parentNode.data
  if (
    parentNode.type === 'testNode' ||
    parentNodeId.startsWith('test-node-') ||
    parentNodeId.startsWith('test:')
  ) {
    let parentDialogueNode: Node | undefined
    if (parentNodeId.startsWith('test:')) {
      const choiceId = parentNodeId.slice(5)
      parentDialogueNode = state.nodes.find((n) => {
        if (n.type !== 'dialogueNode' || !n.data?.choices) return false
        const choices = n.data.choices as (Choice & { choiceId?: string })[]
        return choices.some((c, i) => (c?.choiceId ?? `__idx_${i}`) === choiceId)
      })
    } else {
      const parts = parentNodeId.replace('test-node-', '').split('-choice-')
      if (parts.length === 2) {
        parentDialogueNode = state.nodes.find((n) => n.id === parts[0])
      }
    }
    if (parentDialogueNode) {
      parentNodeContent = {
        ...parentNode.data,
        type: 'testNode',
        parent_speaker: parentDialogueNode.data?.speaker || 'PNJ',
        parent_line: parentDialogueNode.data?.line || '',
      }
    }
  }

  // Ne pas envoyer de test vide pour un choix (évite 422 après suppression du TestNode)
  return normalizeParentContentForGeneration(parentNodeContent)
}

/** Contenu du parent où chaque lien vers `nodeId` (réponse, issue, suite) est rouvert. */
export function reopenTarget(content: Record<string, unknown>, nodeId: string): Record<string, unknown> {
  const reopened: Record<string, unknown> = { ...content }
  if (reopened.nextNode === nodeId) delete reopened.nextNode
  if (Array.isArray(content.choices)) {
    reopened.choices = content.choices.map((raw) => {
      if (!raw || typeof raw !== 'object') return raw
      const choice = { ...(raw as Record<string, unknown>) }
      if (choice.targetNode === nodeId) choice.targetNode = 'END'
      for (const { field } of TEST_RESULT_EDGE_CONFIG) {
        if (choice[field] === nodeId) delete choice[field]
      }
      return choice
    })
  }
  return reopened
}

/** Demande `generate-node` construite comme une génération du graphe, avec ce qu'il faut pour l'appliquer. */
export interface BuiltGenerateNodeRequest {
  request: GenerateNodeRequest
  contextSelections: Record<string, unknown>
  llmModelIdentifier: string | undefined
  targetChoiceIndex: number | null
  generateAllChoices: boolean
  onBatchProgress: ((current: number, total: number) => void) | undefined
}

/**
 * Construit la demande d'une suite depuis `parentNodeId` : fiche de scène, Réglages, modèle de
 * session, réponse et issue visées. Partagée par `generateFromNode` (appel d'un bloc) et
 * l'emplacement à écrire (job diffusé, story 20.11 lot B) : même prompt des deux côtés.
 */
export async function buildGenerateNodeRequest(
  get: () => GraphState,
  parentNodeId: string,
  instructions: string,
  options: Record<string, unknown>,
): Promise<BuiltGenerateNodeRequest> {
  const state = get()
  const parentNode = state.nodes.find((n) => n.id === parentNodeId)
  if (!parentNode) {
    throw new Error(`Nœud parent ${parentNodeId} introuvable`)
  }

  // Variante (story 20.11 lot C) : la réponse qui mène à la réplique est remise ouverte, et la
  // réplique sort du dialogue envoyé, pour que le modèle réécrive cette suite sans la recopier.
  const reopenedNodeId = typeof options.reopen_node_id === 'string' ? options.reopen_node_id : null
  const normalizedContent = reopenedNodeId
    ? reopenTarget(generateNodeParentContent(state, parentNode), reopenedNodeId)
    : generateNodeParentContent(state, parentNode)

  // La fiche de scène est la seule source de PNJ, PJ, lieu, brief, fiches, tons et profil.
  get().ensureSceneStored()
  const generation = openSceneGeneration(
    { scene: get().scene, nodes: state.nodes },
    parentNodeId,
  )
  const contextSelections = generation.contextSelections as unknown as Record<string, unknown>
  // Plafond passé par l'appel (panneau IA, `null` = libre) : il l'emporte sur les Réglages.
  const callMaxChoices =
    'max_choices' in options
      ? typeof options.max_choices === 'number'
        ? options.max_choices
        : null
      : undefined
  const systemPromptOverride =
    typeof options.system_prompt_override === 'string'
      ? options.system_prompt_override
      : undefined
  const llmModelIdentifier =
    typeof options.llm_model_identifier === 'string'
      ? options.llm_model_identifier
      : undefined
  const targetChoiceIndex =
    typeof options.target_choice_index === 'number'
      ? options.target_choice_index
      : null
  const generateAllChoices = options.generate_all_choices === true
  const targetOutcome = isTestOutcomeName(options.target_outcome) ? options.target_outcome : undefined
  const onBatchProgress =
    typeof options.onBatchProgress === 'function'
      ? (options.onBatchProgress as (current: number, total: number) => void)
      : undefined

  const overlay = useGenerationStore.getState().contextDroppingRulesOverlay
  const dialogueIdForCosts = state.dialogueMetadata.filename || undefined
  const dialogueNodesForApi = serializeDialogueNodesForApi(
    reopenedNodeId ? state.nodes.filter((n) => n.id !== reopenedNodeId) : state.nodes,
  )
  // Sans profil, aucune attente : l'envoi reste immédiat.
  const authorProfile = generation.authorProfileId
    ? await resolveSceneAuthorProfile(generation.authorProfileId)
    : undefined
  const request: GenerateNodeRequest = {
    parent_node_id: parentNodeId,
    parent_node_content: normalizedContent,
    user_instructions: withAntiDropClause(
      composeSceneInstructions(generation.brief, instructions),
      overlay,
    ),
    context_selections: contextSelections,
    ...withCallMaxChoices(
      currentGraphGenerationSettings(generation.maxContextTokens, llmModelIdentifier),
      callMaxChoices,
    ),
    npc_speaker_id: generation.npcSpeakerId,
    player_character_id: generation.playerCharacterId,
    ...(systemPromptOverride !== undefined ? { system_prompt_override: systemPromptOverride } : {}),
    narrative_tags: generation.narrativeTags,
    author_profile: authorProfile,
    llm_model_identifier: llmModelIdentifier,
    target_choice_index: targetChoiceIndex,
    ...(targetOutcome ? { target_outcome: targetOutcome } : {}),
    generate_all_choices: generateAllChoices,
    dialogue_id: dialogueIdForCosts,
    dialogue_nodes: dialogueNodesForApi,
    ...getAppliedTemplateLogFields(),
  }
  return {
    request,
    contextSelections,
    llmModelIdentifier,
    targetChoiceIndex,
    generateAllChoices,
    onBatchProgress,
  }
}

export type GenerationSlice = Pick<
  GraphState,
  'generateFromNode' | 'applyGenerateNodeResponse' | 'acceptNode' | 'rejectNode' | 'regenerateNode'
>

export const createGenerationSlice: StateCreator<
  GraphState,
  [],
  [],
  GenerationSlice
> = (set, get) => ({
  generateFromNode: async (
    parentNodeId: string,
    instructions: string,
    options: Record<string, unknown>
  ) => {
    const origin = captureDialogueOrigin(get())
    set({ isGenerating: true })
    try {
      const built = await buildGenerateNodeRequest(get, parentNodeId, instructions, options)
      const response = await graphAPI.generateNode(built.request, {
        llmModelIdentifier: built.llmModelIdentifier ?? undefined,
      })

      return await get().applyGenerateNodeResponse(parentNodeId, response, {
        ...options,
        context_selections: built.contextSelections,
        instructions,
        generate_all_choices: built.generateAllChoices,
        target_choice_index: built.targetChoiceIndex,
        onBatchProgress: built.onBatchProgress,
        _origin: origin,
      })
    } catch (error: unknown) {
      console.error('Erreur lors de la génération de nœud:', error)
      releaseGenerating(origin, get, set)
      throw error
    }
  },

  applyGenerateNodeResponse: async (parentNodeId, response, options = {}) => {
    const requested = options._origin as DialogueOrigin | undefined
    const origin = requested ?? captureDialogueOrigin(get())
    if (!requested) {
      set({ isGenerating: true })
    }
    try {
      // Rien n'attend avant les écritures : ce seul contrôle suffit.
      if (!isOriginStillOpen(origin, get())) {
        throw new Error(staleResultMessage('la génération', origin))
      }
      const state = get()
      const parentNode = state.nodes.find((n) => n.id === parentNodeId)
      if (!parentNode) {
        throw new Error(`Nœud parent ${parentNodeId} introuvable`)
      }

      const contextSelections =
        typeof options.context_selections === 'object' && options.context_selections != null
          ? (options.context_selections as Record<string, unknown>)
          : {}
      const instructions =
        typeof options.instructions === 'string' ? options.instructions : ''
      const targetChoiceIndex =
        typeof options.target_choice_index === 'number'
          ? options.target_choice_index
          : null
      const generateAllChoices = options.generate_all_choices !== false
      const onBatchProgress =
        typeof options.onBatchProgress === 'function'
          ? (options.onBatchProgress as (current: number, total: number) => void)
          : undefined

      const isTestNode =
        parentNode.type === 'testNode' ||
        parentNodeId.startsWith('test-node-') ||
        parentNodeId.startsWith('test:')
      const isBatch = generateAllChoices
      const generatedNodes =
        Array.isArray(response.nodes) && response.nodes.length > 0
          ? response.nodes
          : response.node
          ? [response.node]
          : []

      const generatedNodeIds: string[] = []
      const connectionMap = new Map<
        number | string,
        {
          node: { id: string; [key: string]: unknown }
          conn: { to: string; via_choice_index?: number; connection_type: string }
        }
      >()

      const suggestedConnections = Array.isArray(response.suggested_connections)
        ? response.suggested_connections
        : []

      for (const rawConn of suggestedConnections) {
        const conn = normalizedConn(rawConn as Parameters<typeof normalizedConn>[0])
        const node = generatedNodes.find((n) => n.id === conn.to)
        if (node) {
          const mapKey =
            isTestNode && conn.connection_type
              ? conn.connection_type
              : conn.via_choice_index !== undefined
              ? conn.via_choice_index
              : `conn-${conn.to}`
          connectionMap.set(mapKey, { node, conn })
        }
      }

      let nodesToAdd: Array<{
        node: { id: string; [key: string]: unknown }
        choiceIndex: number
      }>

      if (isTestNode) {
        const testOrder = [
          'test-critical-failure',
          'test-failure',
          'test-success',
          'test-critical-success',
        ]
        nodesToAdd = testOrder
          .map((connType, index) => {
            const entry = connectionMap.get(connType)
            return entry ? { node: entry.node, choiceIndex: index } : null
          })
          .filter(
            (
              item
            ): item is {
              node: { id: string; [key: string]: unknown }
              choiceIndex: number
            } => item !== null
          )
        const mappedNodeIds = new Set(nodesToAdd.map(({ node }) => node.id))
        for (const node of generatedNodes) {
          if (!mappedNodeIds.has(node.id)) {
            nodesToAdd.push({ node, choiceIndex: nodesToAdd.length })
          }
        }
      } else if (isBatch && generatedNodes.length > 0) {
        nodesToAdd = generatedNodes.map((node, index) => ({
          node,
          choiceIndex: index,
        }))
      } else {
        const sortedConnections = Array.from(connectionMap.entries())
          .filter(([key]) => typeof key === 'number')
          .sort((a, b) => (a[0] as number) - (b[0] as number))
        nodesToAdd =
          sortedConnections.length > 0
            ? sortedConnections.map(([choiceIndex, { node }]) => ({
                node,
                choiceIndex: choiceIndex as number,
              }))
            : generatedNodes.map((node, index) => ({ node, choiceIndex: index }))
      }

      const totalToAdd = nodesToAdd.length
      if ((isBatch || (isTestNode && totalToAdd > 1)) && onBatchProgress && totalToAdd > 0) {
        onBatchProgress(0, totalToAdd)
      }

      const nodesToAddBatch: Node[] = []
      const parentWidth = graphParentNodeWidth(parentNode.type)
      const parentHeight = getLayoutNodeHeight(parentNode)
      const parentChoicesCount = Array.isArray(parentNode.data?.choices)
        ? parentNode.data.choices.length
        : 0
      // Cartes de la scène : hauteurs estimées des frères, pour les poser sans chevauchement.
      const textCards = isTextCardsWorkingLayout(state.layout)
      const generatedHeights = textCards
        ? nodesToAdd.map(({ node }) =>
            estimateTextCardHeight({
              data: { ...node, status: totalToAdd === 1 ? 'pending' : 'accepted' },
            })
          )
        : []
      const cardSiblingHeights = (choiceSpecific: boolean, index: number): number[] => {
        if (!choiceSpecific) return generatedHeights
        const parentChoices = (parentNode.data?.choices ?? []) as Array<{ targetNode?: string }>
        return parentChoices.map((choice, choiceIndex) => {
          const existing =
            choiceIndex === targetChoiceIndex
              ? undefined
              : state.nodes.find((node) => node.id === choice?.targetNode)
          return existing ? estimateTextCardHeight(existing) : generatedHeights[index]
        })
      }
      nodesToAdd.forEach(({ node: generatedNode }, index) => {
        const isBatchOrTestNode = isBatch || (isTestNode && totalToAdd > 1)
        const isChoiceSpecific = !isBatchOrTestNode && targetChoiceIndex !== null && parentChoicesCount > 0
        const siblingIndex = isChoiceSpecific ? targetChoiceIndex : index
        const siblingCount = isChoiceSpecific ? parentChoicesCount : totalToAdd
        const childX = childNodeTopLeftX({
          parentX: parentNode.position.x,
          parentWidth,
          childWidth: GRAPH_DIALOGUE_NODE_WIDTH,
          siblingIndex,
          siblingCount,
        })
        const branchOffset = siblingBranchOffset({
          siblingIndex,
          siblingCount,
          spacingMode: state.layoutSpacingMode,
          direction: 'TB',
        })
        const contextGddHash =
          Object.keys(contextSelections).length > 0
            ? simpleHash(JSON.stringify(contextSelections))
            : undefined
        const gddSnapshot =
          Object.keys(contextSelections).length > 0
            ? (JSON.parse(JSON.stringify(contextSelections)) as Record<string, unknown>)
            : undefined
        const apiFp =
          typeof response.context_gdd_content_fingerprint === 'string' &&
          response.context_gdd_content_fingerprint.length > 0
            ? response.context_gdd_content_fingerprint
            : undefined
        const nodeStatus = totalToAdd === 1 ? ('pending' as const) : ('accepted' as const)
        const nodeData: Record<string, unknown> = {
          ...generatedNode,
          status: nodeStatus,
          ...(instructions ? { lastGenerationInstructions: instructions } : {}),
          ...(contextGddHash !== undefined && { contextGddHash }),
          ...(apiFp !== undefined && { contextGddContentFingerprint: apiFp }),
          ...(gddSnapshot !== undefined && { gddContextSelectionsSnapshot: gddSnapshot }),
        }
        if (!nodeHasStructuralDisplayName(nodeData)) {
          nodeData.displayName = deriveAutoDisplayName({
            id: generatedNode.id,
            data: nodeData,
          })
        }
        // Cartes de la scène : dans la direction enregistrée (`nodesLRDirection`).
        const position = textCards
          ? textCardChildPosition({
              parent: parentNode,
              siblingIndex,
              siblingHeights: cardSiblingHeights(isChoiceSpecific, index),
              spacingMode: state.layoutSpacingMode,
              direction: textCardsDirection(state.layout),
            })
          : {
              x: childX + branchOffset.dx,
              y:
                childNodeTopLeftY({
                  parentY: parentNode.position.y,
                  parentHeight,
                }) + branchOffset.dy,
            }
        const newNode: Node = {
          id: generatedNode.id,
          type: 'dialogueNode',
          position,
          data: nodeData,
        }
        nodesToAddBatch.push(newNode)
        generatedNodeIds.push(generatedNode.id)

        if (isBatchOrTestNode && onBatchProgress && totalToAdd > 0) {
          onBatchProgress(index + 1, totalToAdd)
        }
      })

      // Création et liaisons = une seule étape d'annulation : CTRL+Z retire la réplique reçue
      // entière (story 20.11 lot C), au lieu de défaire d'abord les liens puis le nœud.
      get().runAsSingleUndoStep(() => {
        const currentState = get()
        const newNodes = [...currentState.nodes, ...nodesToAddBatch]
        set({
          nodes: newNodes,
          dialogueMetadata: {
            ...currentState.dialogueMetadata,
            node_count: newNodes.length,
          },
        })

        const plannedConnections: PlannedConnection[] = []
        const seenConnectionKeys = new Set<string>()
        const testHandleTypes = ['critical-failure', 'failure', 'success', 'critical-success'] as const

        for (const rawConn of suggestedConnections) {
          const conn = normalizedConn(rawConn as Parameters<typeof normalizedConn>[0])
          const sourceId =
            conn.connection_type === 'choice' || conn.connection_type === 'nextNode'
              ? parentNodeId
              : conn.from
          if (!sourceId || !conn.to) continue
          const sourceHandle =
            conn.connection_type?.startsWith('test-')
              ? conn.connection_type.replace('test-', '')
              : testHandleTypes.includes(conn.connection_type as (typeof testHandleTypes)[number])
                ? conn.connection_type
                : undefined

          if (conn.connection_type === 'choice' && conn.via_choice_index === undefined && !sourceHandle) {
            continue
          }

          appendConnectionIntent(plannedConnections, seenConnectionKeys, {
            sourceId,
            targetId: conn.to,
            choiceIndex: conn.via_choice_index,
            connectionType: conn.connection_type,
            sourceHandle,
          })
        }

        // Un choix testé n'a pas de fil direct : ses issues pendent à la barre de test.
        const targetChoice =
          targetChoiceIndex !== null
            ? (parentNode.data?.choices as Choice[] | undefined)?.[targetChoiceIndex]
            : undefined
        const writesTestOutcomes =
          isTestNode || (targetChoice != null && choiceHasNonemptyTest(targetChoice))

        if (!writesTestOutcomes) {
          if (targetChoiceIndex !== null && generatedNodeIds[0]) {
            appendConnectionIntent(plannedConnections, seenConnectionKeys, {
              sourceId: parentNodeId,
              targetId: generatedNodeIds[0],
              choiceIndex: targetChoiceIndex,
              connectionType: 'choice',
            })
          } else if (
            generateAllChoices &&
            parentChoicesCount > 0 &&
            suggestedConnections.length === 0
          ) {
            nodesToAdd.forEach(({ node, choiceIndex }) => {
              if (choiceIndex >= parentChoicesCount) return
              appendConnectionIntent(plannedConnections, seenConnectionKeys, {
                sourceId: parentNodeId,
                targetId: node.id,
                choiceIndex,
                connectionType: 'choice',
              })
            })
          } else if (parentChoicesCount === 0 && generatedNodeIds[0]) {
            appendConnectionIntent(plannedConnections, seenConnectionKeys, {
              sourceId: parentNodeId,
              targetId: generatedNodeIds[0],
              connectionType: 'nextNode',
            })
          }
        }

        const batchConnect = plannedConnections.length > 1
        if (batchConnect) {
          get()._pushUndoSnapshot()
        }
        for (const connection of plannedConnections) {
          get().connectNodes(
            connection.sourceId,
            connection.targetId,
            connection.choiceIndex,
            connection.connectionType,
            connection.sourceHandle,
            batchConnect ? { skipUndo: true, skipMarkDirty: true } : undefined
          )
        }

        const stateAfterConnections = get()
        let normalized = normalizeTestBars(
          stateAfterConnections.nodes,
          stateAfterConnections.edges,
          stateAfterConnections.layout as { nodes?: Record<string, { x: number; y: number }> } | null
        )
        const outgoingFromParentCount = normalized.edges.filter(
          (edge) => edge.source === parentNodeId
        ).length
        // Une issue seule se poserait sur la barre de test ou sur ses sœurs déjà écrites.
        const shouldAutoLayoutForReadability =
          totalToAdd > 1 || outgoingFromParentCount > 1 || generateAllChoices || writesTestOutcomes

        if (shouldAutoLayoutForReadability) {
          const layoutedNodes = isTextCardsWorkingLayout(stateAfterConnections.layout)
            ? relayoutTextCards(
                normalized.nodes,
                normalized.edges,
                stateAfterConnections.layout,
                stateAfterConnections.layoutSpacingMode
              )
            : calculateDagreLayout(normalized.nodes, normalized.edges, {
                direction: 'TB',
                spacingMode: stateAfterConnections.layoutSpacingMode,
              })
          // Les cartes n'ont pas de barre de test : c'est la carte de la réponse qui ne bouge pas.
          const anchorId = textCards ? cardIdOf(parentNodeId, state.nodes) : parentNodeId
          const anchoredNodes = translateNodesToAnchor(
            layoutedNodes,
            anchorId,
            state.nodes.find((node) => node.id === anchorId)?.position ?? parentNode.position
          )
          normalized = normalizeTestBarsAfterLayout(anchoredNodes, normalized.edges)
        }
        const isDocumentSoT =
          stateAfterConnections.document != null && stateAfterConnections.layout != null
        const docAndLayout = isDocumentSoT
          ? syncDocAndLayout(
              normalized.nodes,
              normalized.edges,
              stateAfterConnections.layout as Record<string, unknown>,
              stateAfterConnections.document as Record<string, unknown>
            )
          : null
        set({
          nodes: normalized.nodes,
          edges: normalized.edges,
          dialogueMetadata: {
            ...stateAfterConnections.dialogueMetadata,
            node_count: normalized.nodes.length,
            edge_count: normalized.edges.length,
          },
          ...(docAndLayout != null && {
            document: docAndLayout.document,
            layout: docAndLayout.layout,
          }),
        })
      })

      set({ isGenerating: false })
      get().markDirty()

      const overlay = useGenerationStore.getState().contextDroppingRulesOverlay
      if (overlay) {
        const detectSelections =
          typeof options.context_selections === 'object' && options.context_selections != null
            ? (options.context_selections as Record<string, unknown>)
            : {}
        const applied = get()
        schedulePostGenerateContextDropDetect(
          applied.nodes,
          applied.edges,
          overlay,
          detectSelections,
        )
      }

      const firstNodeId = generatedNodeIds[0] || generatedNodes[0]?.id
      const batchInfo = generateAllChoices
        ? {
            generatedChoices:
              response.generated_choices_count ?? generatedNodes.length,
            connectedChoices: response.connected_choices_count ?? 0,
            failedChoices: response.failed_choices_count ?? 0,
            totalChoices:
              response.total_choices_count ??
              ((
                parentNode.data as { choices?: unknown[] } | undefined
              )?.choices?.length ?? 0),
          }
        : undefined

      if (generateAllChoices && response.batch_count) {
        console.log(`Génération batch: ${response.batch_count} nœud(s) généré(s)`)
      }

      if (response.warnings?.length) {
        const { toastManager } = await import('../../components/shared/Toast')
        toastManager.show(response.warnings.join('\n'), 'warning', 8000)
      }

      return { nodeId: firstNodeId ?? null, generatedCount: generatedNodeIds.length, batchInfo }
    } catch (error: unknown) {
      console.error('Erreur lors de l\'application de la génération:', error)
      releaseGenerating(origin, get, set)
      throw error
    }
  },

  acceptNode: async (nodeId: string) => {
    const state = get()
    const node = state.nodes.find((n) => n.id === nodeId)
    if (!node) throw new Error(`Nœud ${nodeId} introuvable`)
    if (node.data.status === 'accepted') return
    const origin = captureDialogueOrigin(state)

    // Mise à jour optimiste
    set((currentState) => {
      const nextNodes = currentState.nodes.map((n) =>
        n.id === nodeId ? { ...n, data: { ...n.data, status: 'accepted' as const } } : n
      )
      const synced =
        currentState.document != null && currentState.layout != null
          ? syncDocAndLayout(
              nextNodes,
              currentState.edges,
              currentState.layout as Record<string, unknown>,
              currentState.document as Record<string, unknown>
            )
          : null
      return {
        nodes: nextNodes,
        ...(synced && { document: synced.document, layout: synced.layout }),
      }
    })

    try {
      const dialogueId = get().dialogueMetadata.filename || 'current'
      await graphAPI.acceptNode(dialogueId, nodeId)
      if (!isOriginStillOpen(origin, get())) {
        await showToast(
          `Vous avez changé de dialogue pendant l’acceptation : vérifiez le nœud ${nodeId} dans « ${origin.label} ».`,
          'warning',
        )
        return
      }
      await get().saveDialogue()
      if (isOriginStillOpen(origin, get())) get().markDirty()
    } catch (err) {
      if (!isOriginStillOpen(origin, get())) {
        await showToast(
          `L’acceptation du nœud ${nodeId} dans « ${origin.label} » n’a pas pu être enregistrée.`,
          'error',
        )
        throw err
      }
      // Rollback
      set((currentState) => {
        const nextNodes = currentState.nodes.map((n) =>
          n.id === nodeId ? { ...n, data: { ...n.data, status: 'pending' as const } } : n
        )
        const synced =
          currentState.document != null && currentState.layout != null
            ? syncDocAndLayout(
              nextNodes,
              currentState.edges,
              currentState.layout as Record<string, unknown>,
              currentState.document as Record<string, unknown>
            )
            : null
        return {
          nodes: nextNodes,
          ...(synced && { document: synced.document, layout: synced.layout }),
        }
      })
      const { toastManager } = await import('../../components/shared/Toast')
      toastManager.show(
        'Impossible de sauvegarder l\u2019acceptation. Réessayez.',
        'error',
        5000
      )
      throw err
    }
  },

  regenerateNode: async (nodeId: string, newInstructions: string) => {
    const state = get()
    const node = state.nodes.find((n) => n.id === nodeId)
    if (!node) throw new Error(`Nœud ${nodeId} introuvable`)

    const incomingEdge = state.edges.find((e) => e.target === nodeId)
    const parentId = incomingEdge?.source
    const parentNode = parentId ? state.nodes.find((n) => n.id === parentId) : null
    if (!parentNode) throw new Error(`Nœud parent introuvable pour ${nodeId}`)

    const origin = captureDialogueOrigin(state)
    set({ isGenerating: true })
    try {
      const dialogueId = state.dialogueMetadata.filename || 'current'
      // Les arêtes de choix portent `choiceIndex` (documentToGraph, buildChoiceEdge) ;
      // `via_choice_index` n'existe que dans les connexions renvoyées par l'API.
      const incomingData = incomingEdge?.data as
        | { choiceIndex?: unknown; via_choice_index?: unknown }
        | undefined
      const via_choice_index =
        typeof incomingData?.choiceIndex === 'number'
          ? incomingData.choiceIndex
          : typeof incomingData?.via_choice_index === 'number'
            ? incomingData.via_choice_index
            : undefined

      const existingData = node.data as Record<string, unknown>
      get().ensureSceneStored()
      const generation = openSceneGeneration(
        { scene: get().scene, nodes: state.nodes },
        parentNode.id,
      )
      // L'endpoint de régénération lit le PNJ dans scene_protagonists (pas de champ dédié).
      const regenSelections = generation.contextSelections as unknown as Record<string, unknown>

      const overlay = useGenerationStore.getState().contextDroppingRulesOverlay
      const authorProfile = generation.authorProfileId
        ? await resolveSceneAuthorProfile(generation.authorProfileId)
        : undefined
      // Le modèle de session est envoyé : sinon le serveur régénère avec son défaut, qui peut
      // refuser le raisonnement filtré pour le modèle de session.
      const model = useLLMStore.getState?.()?.model
      const response = await graphAPI.regenerateNode(nodeId, {
        dialogue_id: dialogueId,
        new_instructions: withAntiDropClause(
          composeSceneInstructions(generation.brief, newInstructions),
          overlay,
        ),
        preserve_connections: true,
        parent_node_id: parentNode.id,
        parent_node_content: parentNode.data as Record<string, unknown>,
        context_selections: regenSelections,
        via_choice_index,
        player_character_id: generation.playerCharacterId,
        narrative_tags: generation.narrativeTags,
        author_profile: authorProfile,
        dialogue_nodes: serializeDialogueNodesForApi(state.nodes),
        ...(model ? { llm_model_identifier: model } : {}),
        ...currentGraphGenerationSettings(generation.maxContextTokens, model),
        ...getAppliedTemplateLogFields(),
      })
      if (!isOriginStillOpen(origin, get())) {
        releaseGenerating(origin, get, set)
        await showToast(staleResultMessage(`la régénération du nœud ${nodeId}`, origin), 'warning')
        return
      }
      if (!get().nodes.some((n) => n.id === nodeId)) {
        releaseGenerating(origin, get, set)
        await showToast(
          `Le nœud ${nodeId} a été supprimé pendant l’appel : la régénération n’a pas été appliquée.`,
          'warning',
        )
        return
      }
      const existingHistory = (existingData.regenerationHistory as Array<{ instructions: string; timestamp: string; generationId: string }>) ?? []
      const newEntry = {
        timestamp: new Date().toISOString(),
        instructions: newInstructions,
        generationId: crypto.randomUUID(),
      }
      const regenerationHistory = [...existingHistory, newEntry].slice(-10)
      const regenFp =
        typeof response.context_gdd_content_fingerprint === 'string' &&
        response.context_gdd_content_fingerprint.length > 0
          ? response.context_gdd_content_fingerprint
          : undefined

      const newData = {
        ...response.node,
        id: nodeId,
        status: 'pending' as const,
        lastGenerationInstructions: newInstructions,
        regenerationHistory,
        contextGddHash: simpleHash(JSON.stringify(regenSelections)),
        ...(regenFp !== undefined && { contextGddContentFingerprint: regenFp }),
        gddContextSelectionsSnapshot: regenSelections,
      }

      runGraphTransaction(get, set, (s) => ({
        nodes: s.nodes.map((n) => (n.id === nodeId ? { ...n, data: newData } : n)),
        isGenerating: false,
      }))
      if (overlay) {
        const applied = get()
        schedulePostGenerateContextDropDetect(
          applied.nodes,
          applied.edges,
          overlay,
          regenSelections,
        )
      }
    } catch (err) {
      releaseGenerating(origin, get, set)
      console.error('Erreur lors de la régénération du nœud:', err)
      if (!isOriginStillOpen(origin, get())) {
        // Résolue et non rejetée : la modale ne doit pas rester ouverte sur l'autre dialogue.
        await showToast(
          `La régénération du nœud ${nodeId} demandée dans « ${origin.label} » a échoué.`,
          'error',
        )
        return
      }
      const { toastManager } = await import('../../components/shared/Toast')
      toastManager.show('Régénération échouée. Réessayez.', 'error', 5000)
      throw err
    }
  },

  rejectNode: async (nodeId: string) => {
    const state = get()
    const node = state.nodes.find((n) => n.id === nodeId)
    if (!node) throw new Error(`Nœud ${nodeId} introuvable`)

    const dialogueId = state.dialogueMetadata.filename || 'current'
    const origin = captureDialogueOrigin(state)
    try {
      await graphAPI.rejectNode(dialogueId, nodeId)
      if (!isOriginStillOpen(origin, get())) {
        await showToast(
          `Vous avez changé de dialogue : le rejet n’a pas été appliqué, le nœud ${nodeId} est toujours dans « ${origin.label} ».`,
          'warning',
        )
        return
      }
      // Marquer le nœud comme supprimé dans l'historique des coûts (AC#5)
      markNodeDeleted(nodeId, dialogueId).catch((err) => {
        console.warn('mark-node-deleted non-critique:', err)
      })
    } catch (err) {
      console.error('Erreur lors du rejet du nœud:', err)
      const { toastManager } = await import('../../components/shared/Toast')
      toastManager.show(
        isOriginStillOpen(origin, get())
          ? 'Impossible de rejeter le nœud. Réessayez.'
          : `Impossible de rejeter le nœud ${nodeId} de « ${origin.label} ».`,
        'error',
        5000,
      )
      throw err
    }

    try {
      set((currentState) => {
        let updatedNodes = [...currentState.nodes]
        let updatedEdges = [...currentState.edges]

        updatedNodes = updatedNodes.map((n) => {
          if (n.type === 'dialogueNode' && n.data.choices) {
            const choices = n.data.choices as Choice[]
            const hasReference = choices.some((choice) => choice.targetNode === nodeId)
            if (hasReference) {
              const cleanedChoices = choices.map((choice) => {
                if (choice.targetNode === nodeId) {
                  const { targetNode: removedTargetNode, ...rest } = choice
                  void removedTargetNode
                  return rest
                }
                return choice
              })
              return { ...n, data: { ...n.data, choices: cleanedChoices } }
            }
          }
          if (n.data.nextNode === nodeId) {
            const { nextNode: removedNextNode, ...restData } = n.data
            void removedNextNode
            return { ...n, data: restData }
          }
          return n
        })
        updatedEdges = updatedEdges.filter(
          (e) => e.source !== nodeId && e.target !== nodeId
        )
        const nextState = { ...currentState, nodes: updatedNodes, edges: updatedEdges }
        if (nextState.document != null && nextState.layout != null) {
          const { document, layout } = syncDocAndLayout(
            updatedNodes,
            updatedEdges,
            nextState.layout as Record<string, unknown>,
            nextState.document as Record<string, unknown>
          )
          return { ...nextState, document, layout }
        }
        return nextState
      })

      get().deleteNode(nodeId)
      await get().saveDialogue()

      const { toastManager } = await import('../../components/shared/Toast')
      toastManager.show('Nœud rejeté', 'info', 3000)
      if (isOriginStillOpen(origin, get())) get().markDirty()
    } catch (err) {
      console.error('Erreur après rejet (sauvegarde):', err)
      const { toastManager } = await import('../../components/shared/Toast')
      toastManager.show(
        'Nœud retiré du graphe mais la sauvegarde a échoué. Réessayez de sauvegarder.',
        'error',
        5000
      )
      throw err
    }
  },
})
