/**
 * Slice persistance du store graphe.
 * Gère le chargement (loadDialogue, loadDialogueByDocumentId), la sauvegarde (saveDialogue)
 * et l'export Unity (exportToUnity).
 */
import type { StateCreator } from 'zustand'
import type { Node, Edge } from 'reactflow'
import type { GraphState } from '../types/graphState'
import type { SaveGraphResponse } from '../../types/graph'
import * as graphAPI from '../../api/graph'
import * as documentsAPI from '../../api/documents'
import { documentToGraph, graphToDocument, buildLayoutFromNodes } from '../../utils/documentToGraph'
import { calculateDagreLayout, getLayoutNodeHeight } from '../../utils/dagreLayout'
import { createQuietTask, QUIET_WORK_DELAY_MS } from '../../utils/quietWork'
import {
  isTextCardsWorkingLayout,
  mergeLayoutWithNodePositions,
  toPersistedLayout,
  toTextCardsWorkingLayout,
} from '../../utils/syncDocLayout'
import { projectTextCardGraph, sortByPortOrder } from '../../utils/textCardGraph'
import {
  calculateTextCardLayout,
  textCardChildPosition,
  textCardNodeSize,
  textCardsDirection,
  TEXT_CARD_WIDTH,
  type TextCardLayoutDirection,
} from '../../utils/textCardLayout'
import {
  childNodeTopLeftX,
  childNodeTopLeftY,
  graphParentNodeWidth,
  GRAPH_DIALOGUE_NODE_WIDTH,
  GRAPH_PARENT_TO_CHILD_CLEARANCE_Y,
  GRAPH_SIBLING_GAP_X,
  GRAPH_TEST_NODE_WIDTH,
} from '../../utils/graphNodeLayout'
import { useUiLayoutStore } from '../uiLayoutStore'
import {
  ensureValidNode,
  normalizeChoiceHandleInEdges,
  normalizeTestBars,
  normalizeTestBarsAfterLayout,
  documentRequiresChoiceIdMigration,
} from '../../utils/graphNormalizers'
import {
  mergeIntentionalCycleIdsIntoLayout,
  readIntentionalCycleIdsFromLayout,
} from '../../utils/layoutIntentionalCycles'
import {
  applyBindingsToDocument,
  parseBindingsFromDocument,
} from '../../utils/dialogueFlagBindings'
import { getErrorMessage } from '../../types/errors'
import { useGraphViewStore } from '../graphViewStore'
import {
  blockingDraftReport,
  extractValidationIssuesFromApiError,
  inlineValidationToastMessage,
  type DocumentFieldError,
} from '../../utils/documentValidationFieldErrors'
import {
  acknowledgeJournal,
  discardJournal,
  isJournaled,
  readJournalEntry,
  writeJournalEntry,
  type JournalEntry,
} from '../../utils/graphJournal'
import type { DialogueFlagBinding } from '../../types/dialogueFlags'
import { useAuthStore } from '../authStore'
import { parseSceneSheet, type SceneSheet } from '../../utils/sceneSheet'
import { cloneJson } from '../../utils/cloneJson'
import { sameJson } from '../../utils/sameJson'
import type { ComparableScene } from '../../utils/sceneVersionDiff'
import type { SceneVersionContent } from '../../types/sceneVersions'
import { openDialogueId } from '../utils/dialogueOrigin'
import { isNetworkSaveError } from '../../utils/graphSaveStatus'

function unityNodesFromGraph(state: GraphState): Array<{ id?: string }> {
  const doc = graphToDocument(state.nodes, state.edges) as {
    nodes?: Array<{ id?: string }>
  }
  return doc.nodes ?? []
}

function hasLayoutPositions(
  layout: { nodes?: Record<string, { x: number; y: number }> } | undefined,
): boolean {
  const nodes = layout?.nodes
  if (!nodes) return false
  return Object.values(nodes).some(
    (position) => typeof position?.x === 'number' && typeof position?.y === 'number',
  )
}

function normalizeGraphForLoad(
  nodes: Node[],
  edges: Edge[],
  get: () => GraphState,
  layoutPositions: { nodes?: Record<string, { x: number; y: number }> } | undefined,
  // Vrai seulement si le layout de l'appelant range ces positions à part (cartes de la scène) :
  // une disposition des cartes ne doit jamais finir sous la clé des positions du graphe historique.
  textCards = false,
  cardsDirection: TextCardLayoutDirection = 'LR',
): { nodes: Node[]; edges: Edge[] } {
  const shouldAutoLayout = !hasLayoutPositions(layoutPositions)
  let normalized = normalizeTestBars(nodes, edges, shouldAutoLayout ? null : layoutPositions)
  if (shouldAutoLayout && normalized.nodes.length > 1) {
    normalized = normalizeTestBarsAfterLayout(
      autoLayoutForLoad(normalized.nodes, normalized.edges, get().layoutSpacingMode, textCards),
      normalized.edges,
    )
  } else if (!shouldAutoLayout) {
    normalized = {
      ...normalized,
      nodes: placeNodesBesideParents(normalized.nodes, normalized.edges, layoutPositions?.nodes, {
        textCards,
        direction: cardsDirection,
        spacingMode: get().layoutSpacingMode,
      }),
    }
  }
  return normalized
}

/**
 * Un nœud sans position sous la clé de la vue ouverte (créé dans l'autre vue) se pose à côté de
 * son parent déjà placé, comme une génération l'y mettrait : règle des cartes en scène
 * (`textCardChildPosition`, direction enregistrée), sous le parent ailleurs. Une barre de test
 * dont la réplique a sa position est déjà rangée sous elle par `normalizeTestBars`. Un nœud sans
 * parent placé se range à droite de l'ensemble, jamais à l'abscisse 0.
 */
function placeNodesBesideParents(
  nodes: Node[],
  edges: Edge[],
  stored: Record<string, { x: number; y: number }> | undefined,
  options: { textCards: boolean; direction: TextCardLayoutDirection; spacingMode: GraphState['layoutSpacingMode'] },
): Node[] {
  const isStored = (id: string) =>
    typeof stored?.[id]?.x === 'number' && typeof stored?.[id]?.y === 'number'
  if (options.textCards && nodes.some((node) => node.type === 'testNode')) {
    // Le canvas des cartes n'a pas de barre : une suite d'issue se pose à côté de sa carte.
    const cardGraph = projectTextCardGraph(nodes, edges)
    const cards = new Map(
      placeNodesBesideParents(cardGraph.nodes, cardGraph.edges, stored, options).map((card) => [card.id, card]),
    )
    return nodes.map((node) => cards.get(node.id) ?? node)
  }
  const placed = new Set(nodes.filter((node) => isStored(node.id)).map((node) => node.id))
  for (const node of nodes) {
    if (node.type === 'testNode' && edges.some((edge) => edge.target === node.id && placed.has(edge.source))) {
      placed.add(node.id)
    }
  }
  if (placed.size === nodes.length) return nodes
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const outgoingOf = (source: Node): Edge[] => {
    const choices = (source.data?.choices ?? []) as Array<{ choiceId?: string } | undefined>
    const outgoing = edges.filter((edge) => edge.source === source.id && byId.has(edge.target))
    if (options.textCards) return sortByPortOrder([source], outgoing)
    const rank = (edge: Edge) => {
      const index = choices.findIndex(
        (choice, choiceIndex) => edge.sourceHandle === `choice:${choice?.choiceId ?? `__idx_${choiceIndex}`}`,
      )
      return index < 0 ? choices.length + outgoing.indexOf(edge) : index
    }
    return [...outgoing].sort((a, b) => rank(a) - rank(b))
  }
  let progressed = true
  while (progressed) {
    progressed = false
    for (const node of nodes) {
      if (placed.has(node.id)) continue
      const parentEdge = edges.find((edge) => edge.target === node.id && placed.has(edge.source))
      const parent = parentEdge && byId.get(parentEdge.source)
      if (!parent) continue
      const siblings = outgoingOf(parent)
      const siblingIndex = Math.max(0, siblings.findIndex((edge) => edge.target === node.id))
      const position = options.textCards
        ? textCardChildPosition({
            parent,
            siblingIndex,
            siblingHeights: siblings.map((edge) => textCardNodeSize(byId.get(edge.target)!).height),
            spacingMode: options.spacingMode,
            direction: options.direction,
          })
        : {
            x: childNodeTopLeftX({
              parentX: parent.position.x,
              parentWidth: graphParentNodeWidth(parent.type),
              childWidth: node.type === 'testNode' ? GRAPH_TEST_NODE_WIDTH : GRAPH_DIALOGUE_NODE_WIDTH,
              siblingIndex,
              siblingCount: siblings.length,
            }),
            y: childNodeTopLeftY({ parentY: parent.position.y, parentHeight: getLayoutNodeHeight(parent) }),
          }
      const moved = { ...node, position }
      byId.set(node.id, moved)
      placed.add(node.id)
      progressed = true
    }
  }
  const placedNodes = nodes.filter((node) => placed.has(node.id)).map((node) => byId.get(node.id)!)
  const right = Math.max(
    0,
    ...placedNodes.map((node) => node.position.x + (options.textCards ? textCardNodeSize(node).width : TEXT_CARD_WIDTH))
  )
  let nextY = Math.min(0, ...placedNodes.map((node) => node.position.y))
  return nodes.map((node) => {
    if (placed.has(node.id)) return byId.get(node.id)!
    const position = { x: right + GRAPH_SIBLING_GAP_X, y: nextY }
    // Cartes : hauteur au palier « écrire » (A9, A10), jamais la mesure du DOM, qui suit le palier.
    const height = options.textCards ? textCardNodeSize(node).height : getLayoutNodeHeight(node)
    nextY += height + GRAPH_PARENT_TO_CHILD_CLEARANCE_Y
    return { ...node, position }
  })
}

function autoLayoutForLoad(
  nodes: Node[],
  edges: Edge[],
  spacingMode: GraphState['layoutSpacingMode'],
  textCards: boolean,
): Node[] {
  return textCards
    ? calculateTextCardLayout(nodes, edges, { spacingMode })
    : calculateDagreLayout(nodes, edges, { direction: 'TB', spacingMode })
}

/**
 * Première ouverture en scène : la disposition des cartes qui vient d'être calculée se range
 * tout de suite sous `nodesLR`, sans réécrire le document, pour que l'ouverture suivante la
 * reprenne. Rien pour qui ne peut pas écrire (invité, lecture seule).
 */
function persistFirstTextCardsLayout(
  get: () => GraphState,
  set: (partial: Partial<GraphState>) => void,
  documentId: string,
  loadSeq: number,
): void {
  const state = get()
  if (state.canEditDocument === false || useAuthStore.getState().user?.role === 'guest' || !state.layout) {
    return
  }
  void documentsAPI
    .putLayout(documentId, {
      layout: toPersistedLayout(state.layout),
      revision: state.layoutRevision ?? 1,
    })
    .then(({ revision }) => {
      if (get().activeLoadSeq === loadSeq && get().documentId === documentId) {
        set({ layoutRevision: revision })
      }
    })
    .catch((error: unknown) => console.warn('Disposition des cartes non enregistrée :', error))
}

/** Document et layout serveur projetés comme le graphe les tient (positions des cartes en scène). */
function projectStoredDialogue(
  doc: Record<string, unknown>,
  serverLayout: Record<string, unknown>,
  get: () => GraphState,
): {
  nodes: Node[]
  edges: Edge[]
  layout: Record<string, unknown>
  layoutPositions: { nodes: Record<string, { x: number; y: number }> } | undefined
  textCards: boolean
} {
  const textCards = useUiLayoutStore.getState().textCards
  const layoutBlob = textCards ? toTextCardsWorkingLayout(serverLayout) : serverLayout
  const layoutPositions = layoutBlob?.nodes
    ? { nodes: layoutBlob.nodes as Record<string, { x: number; y: number }> }
    : undefined
  const { nodes: projectedNodes, edges: projectedEdges } = documentToGraph(doc, layoutPositions)
  const normalized = normalizeGraphForLoad(
    projectedNodes,
    projectedEdges,
    get,
    layoutPositions,
    textCards,
    textCardsDirection(layoutBlob),
  )
  return {
    ...normalized,
    layout: mergeLayoutWithNodePositions(layoutBlob, normalized.nodes),
    layoutPositions,
    textCards,
  }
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

export function buildSavePayload(state: GraphState): SavePayload {
  const document = graphToDocument(state.nodes, state.edges) as unknown as Record<string, unknown>
  // Le graphe ne porte pas le titre (Éditer, fiche de scène) mais ne doit pas l'effacer.
  const documentTitle = (state.document as Record<string, unknown> | null)?.title
  if (typeof documentTitle === 'string' && documentTitle.trim()) document.title = documentTitle
  const flagBindings = state.dialogueFlagBindings ?? []
  applyBindingsToDocument(document, flagBindings)
  const layout = mergeIntentionalCycleIdsIntoLayout(
    mergeLayoutWithNodePositions(
      state.layout ?? buildLayoutFromNodes(state.nodes),
      state.nodes,
    ) as Record<string, unknown>,
    state.intentionalCycles,
  )
  return { document, scene: state.scene, layout, flagBindings }
}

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
export function comparableVersion(version: SceneVersionContent, get: () => GraphState): ComparableScene {
  const document = cloneJson(version.document)
  const projected = projectStoredDialogue(document, cloneJson(version.layout ?? {}), get)
  const intentionalCycles = readIntentionalCycleIdsFromLayout(projected.layout)
  const comparable = comparableScene({
    ...get(),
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

function journalEntryOf(
  documentId: string,
  seq: number,
  baseRevision: number,
  payload: SavePayload,
  state: GraphState,
): JournalEntry {
  return {
    dirty: { scene: state.sceneDirty, title: state.titleDirty, flags: state.flagsDirty },
    documentId,
    seq,
    baseRevision,
    savedAt: Date.now(),
    document: payload.document,
    scene: payload.scene,
    layout: toPersistedLayout(payload.layout),
    flagBindings: payload.flagBindings,
  }
}

function journalContentMatches(entry: JournalEntry, payload: SavePayload): boolean {
  return (
    sameJson(entry.document, payload.document) &&
    sameJson(entry.scene, payload.scene) &&
    sameJson(entry.flagBindings, payload.flagBindings)
  )
}

/** Invité ou dialogue en lecture seule : rien n'est journalisé ni proposé. */
function journalDisabled(state: GraphState): boolean {
  return state.canEditDocument === false || useAuthStore.getState().user?.role === 'guest'
}

/**
 * Entrée de journal de l'état courant, si une saisie non acquittée doit y être copiée : document
 * ouvert, modifiable, sans reprise en attente. `null` sinon. Même contenu que l'enregistrement.
 */
export function pendingJournalEntry(state: GraphState): JournalEntry | null {
  const documentId = state.documentId
  if (!documentId || !state.hasUnsavedChanges || journalDisabled(state)) return null
  if (state.journalRecovery?.documentId === documentId) return null
  const baseRevision = state.documentRevision ?? 1
  if (isJournaled(documentId, state.clientSeq, baseRevision)) return null
  return journalEntryOf(documentId, state.clientSeq, baseRevision, buildSavePayload(state), state)
}

/**
 * Ouverture d'une scène : un journal identique au serveur est effacé (déjà acquitté) ; différent,
 * il est proposé à la reprise, jamais appliqué ni jeté en silence.
 */
async function checkJournalRecovery(
  documentId: string,
  loaded: GraphState,
  get: () => GraphState,
  set: (partial: Partial<GraphState>) => void,
): Promise<void> {
  if (journalDisabled(loaded)) return
  const entry = await readJournalEntry(documentId)
  if (!entry) return
  const current = get()
  if (current.activeLoadSeq !== loaded.activeLoadSeq || current.documentId !== documentId) return
  const payload = buildSavePayload(loaded)
  const contentMatches = journalContentMatches(entry, payload)
  if (contentMatches && sameJson(entry.layout, toPersistedLayout(payload.layout))) {
    await discardJournal(documentId)
    return
  }
  const serverRevision = loaded.documentRevision ?? 1
  set({
    journalRecovery: {
      documentId,
      entry,
      // Le serveur a pu avancer par le PUT du document de cet enregistrement même (layout
      // jamais acquitté) : seul un contenu différent dit qu'il a été modifié ailleurs.
      conflict: serverRevision > entry.baseRevision && !contentMatches,
      serverRevision,
    },
  })
}

function applySaveFieldValidationErrors(
  get: () => GraphState,
  set: (partial: Partial<GraphState>) => void,
  error: unknown,
): { fieldErrors: DocumentFieldError[]; userMessage: string } {
  const snap = get()
  const { fieldErrors, unmappedMessages } = extractValidationIssuesFromApiError(
    error,
    unityNodesFromGraph(snap),
    snap.nodes,
  )
  if (fieldErrors.length > 0) {
    get().setDocumentFieldErrors(fieldErrors)
    const first = fieldErrors[0]
    if (first?.nodeId) {
      get().setSelectedNode(first.nodeId)
      useGraphViewStore.getState().focusNode(first.nodeId)
    }
  } else {
    get().clearDocumentFieldErrors()
  }
  const userMessage =
    fieldErrors.length > 0
      ? inlineValidationToastMessage(fieldErrors.length)
      : (unmappedMessages[0] ?? getErrorMessage(error))
  if (fieldErrors.length > 0) {
    set({ lastSaveError: null })
  }
  return { fieldErrors, userMessage }
}

function revisionConflictOf(error: unknown): number | null {
  const response = (error as { response?: { status?: number; data?: { revision?: unknown } } })
    ?.response
  const revision = response?.data?.revision
  return response?.status === 409 && typeof revision === 'number' ? revision : null
}

function conflictDocumentOf(error: unknown): Record<string, unknown> | undefined {
  const document = (error as { response?: { data?: { document?: unknown } } })?.response?.data
    ?.document
  return document && typeof document === 'object' ? (document as Record<string, unknown>) : undefined
}

/** La fiche de scène ne reste pas dans `document` : les exports en partent. */
function splitScene(source: Record<string, unknown>): {
  document: Record<string, unknown>
  scene: SceneSheet | null
} {
  const { scene, ...document } = source
  return { document, scene: parseSceneSheet(scene) }
}

/** Auteur unique : le graphe ouvert l'emporte sur une révision serveur plus récente. */
export const DELETED_DIALOGUE_MESSAGE =
  "Ce dialogue a été supprimé : les modifications du graphe ne sont plus enregistrées. Ouvrez un autre dialogue."

export function isDeletedDocumentError(error: unknown): boolean {
  return (error as { response?: { status?: number } })?.response?.status === 404
}

async function putOverwritingRevisionConflict<T>(
  put: (revision: number, serverDocument?: Record<string, unknown>) => Promise<T>,
  revision: number,
): Promise<{ result: T; conflicted: boolean }> {
  try {
    return { result: await put(revision), conflicted: false }
  } catch (error) {
    const serverRevision = revisionConflictOf(error)
    if (serverRevision === null) throw error
    return { result: await put(serverRevision, conflictDocumentOf(error)), conflicted: true }
  }
}

export type PersistenceSlice = Pick<
  GraphState,
  | 'loadDialogue'
  | 'loadDialogueByDocumentId'
  | 'loadDialogueFromRawJson'
  | 'applyUnityDocumentNodes'
  | 'saveDialogue'
  | 'exportToUnity'
  | 'incrementLoadSeq'
  | 'applyLoadResult'
  | 'setDeletingDocument'
  | 'resumeJournal'
  | 'discardJournalRecovery'
  | 'setTextCardsMode'
  | 'markVersionOrigin'
  | 'restoreSceneVersion'
>

let saveQueue: Promise<void> | null = null

/** Cartes de la scène (20.2) : la validation qui suit un enregistrement attend une pause. */
const quietValidation = createQuietTask(QUIET_WORK_DELAY_MS)

/** Révision envoyée par chaque PUT en vol : celle qu'une sauvegarde keepalive doit attendre + 1. */
const revisionsInFlight: { document: number | null; layout: number | null } = {
  document: null,
  layout: null,
}

async function trackRevisionInFlight<T>(
  stage: 'document' | 'layout',
  revision: number,
  put: () => Promise<T>,
): Promise<T> {
  revisionsInFlight[stage] = revision
  try {
    return await put()
  } finally {
    if (revisionsInFlight[stage] === revision) revisionsInFlight[stage] = null
  }
}

export const createPersistenceSlice: StateCreator<GraphState, [], [], PersistenceSlice> = (
  set,
  get,
) => ({
  loadDialogue: async (
    jsonContent: string,
    savedPositions?: Record<string, { x: number; y: number }>,
    explicitFilename?: string,
  ) => {
    const loadSeq = get().activeLoadSeq
    set({ isLoading: true })
    try {
      const response = await graphAPI.loadGraph({
        json_content: jsonContent,
      })

      const filename = explicitFilename || response.metadata.filename

      const nodes: Node[] = response.nodes.map((node) => {
        const raw = ensureValidNode({
          id: node.id,
          type: node.type ?? 'dialogueNode',
          position: node.position ?? { x: 0, y: 0 },
          data: node.data,
        })
        const position = savedPositions?.[node.id] ?? raw.position
        return {
          ...raw,
          position:
            typeof position?.x === 'number' && typeof position?.y === 'number'
              ? position
              : raw.position,
        }
      })

      let edges: Edge[] = response.edges.map((edge) => ({
        id: edge.id,
        source: edge.source,
        target: edge.target,
        type: edge.type || 'default',
        label: edge.label,
        data: edge.data,
        ...(edge.sourceHandle && { sourceHandle: edge.sourceHandle }),
      }))
      edges = normalizeChoiceHandleInEdges(edges, nodes)

      const normalized = normalizeGraphForLoad(
        nodes,
        edges,
        get,
        savedPositions ? { nodes: savedPositions } : undefined,
      )
      const document = graphToDocument(normalized.nodes, normalized.edges) as unknown as Record<
        string,
        unknown
      >
      const layout = buildLayoutFromNodes(normalized.nodes) as unknown as Record<string, unknown>

      get().applyLoadResult({
        nodes: normalized.nodes,
        edges: normalized.edges,
        document,
        layout,
        metadata: {
          title: response.metadata.title,
          node_count: normalized.nodes.length,
          edge_count: normalized.edges.length,
          filename,
        },
        documentId: filename ?? '',
        documentRevision: 1,
        layoutRevision: 1,
        loadSeq,
      })
      get().normalizeEdgeColors({ skipMarkDirty: true })
    } catch (error) {
      if (get().activeLoadSeq !== loadSeq) return
      console.error('Erreur lors du chargement du graphe:', error)
      set({ isLoading: false })
      throw error
    }
  },

  /** Charge depuis le JSON brut (frontend uniquement). Fallback 404 documents ou 422 missing_choice_id. */
  loadDialogueFromRawJson: async (jsonContent: string, documentId: string) => {
    const loadSeq = get().activeLoadSeq
    set({ isLoading: true })
    try {
      let parsed: unknown
      try {
        parsed = JSON.parse(jsonContent)
      } catch {
        throw new Error('Contenu JSON invalide')
      }
      const { document: doc, scene } = splitScene(
        Array.isArray(parsed)
          ? { schemaVersion: '1.1.0', nodes: parsed }
          : (parsed as Record<string, unknown>),
      )

      let layoutPositions: { nodes: Record<string, { x: number; y: number }> } | undefined
      let serverLayout: Record<string, unknown> = {}
      try {
        const layoutRes = await documentsAPI.getLayout(documentId)
        serverLayout = (layoutRes?.layout ?? {}) as Record<string, unknown>
      } catch {
        // Fallback sessionStorage removed as per plan
      }
      const textCards = useUiLayoutStore.getState().textCards
      if (textCards) serverLayout = toTextCardsWorkingLayout(serverLayout)
      const storedNodes = serverLayout.nodes as Record<string, { x: number; y: number }> | undefined
      if (storedNodes && typeof storedNodes === 'object' && Object.keys(storedNodes).length > 0) {
        layoutPositions = { nodes: storedNodes }
      }

      const { nodes: projectedNodes, edges: projectedEdges } = documentToGraph(doc, layoutPositions)
      const normalized = normalizeGraphForLoad(
        projectedNodes,
        projectedEdges,
        get,
        layoutPositions,
        textCards,
        textCardsDirection(serverLayout),
      )
      const layoutBlob = mergeLayoutWithNodePositions(serverLayout, normalized.nodes)
      const nodeCount = normalized.nodes.filter((n) => n.type !== 'testNode').length

      get().applyLoadResult({
        nodes: normalized.nodes,
        edges: normalized.edges,
        document: doc,
        layout: layoutBlob,
        metadata: {
          title: 'Dialogue Unity',
          node_count: nodeCount,
          edge_count: normalized.edges.length,
          filename: documentId,
        },
        documentId,
        documentRevision: 1,
        layoutRevision: 1,
        loadSeq,
        scene,
      })
      get().normalizeEdgeColors({ skipMarkDirty: true })
    } catch (error) {
      if (get().activeLoadSeq !== loadSeq) return
      set({ isLoading: false })
      throw error
    }
  },

  applyUnityDocumentNodes: (unityNodes: unknown[]) => {
    if (!Array.isArray(unityNodes)) return
    const state = get()
    const existingDoc =
      state.document && typeof state.document === 'object' && !Array.isArray(state.document)
        ? { ...(state.document as Record<string, unknown>) }
        : { schemaVersion: '1.2.0' }
    const doc: Record<string, unknown> = {
      ...existingDoc,
      schemaVersion: String(existingDoc.schemaVersion ?? '1.2.0'),
      nodes: unityNodes,
    }
    const layoutPositions: Record<string, { x: number; y: number }> = {}
    for (const node of state.nodes) {
      if (
        node?.id &&
        node.position &&
        typeof node.position.x === 'number' &&
        typeof node.position.y === 'number'
      ) {
        layoutPositions[node.id] = { x: node.position.x, y: node.position.y }
      }
    }
    const { nodes: projectedNodes, edges: projectedEdges } = documentToGraph(
      doc,
      Object.keys(layoutPositions).length > 0 ? { nodes: layoutPositions } : undefined,
    )
    const dialogueNodeCount = projectedNodes.filter((n) => n.type !== 'testNode').length
    set({
      nodes: projectedNodes,
      edges: projectedEdges,
      document: doc,
      dialogueMetadata: {
        ...state.dialogueMetadata,
        node_count: dialogueNodeCount,
        edge_count: projectedEdges.length,
      },
    })
    get().markDirty()
  },

  loadDialogueByDocumentId: async (documentId: string) => {
    const loadSeq = get().activeLoadSeq
    set({ isLoading: true })
    try {
      const [docResponse, layoutResponse] = await Promise.all([
        documentsAPI.getDocument(documentId),
        documentsAPI.getLayout(documentId).catch((err: { response?: { status?: number } }) => {
          if (err?.response?.status === 404) {
            return { layout: {}, revision: 1 }
          }
          throw err
        }),
      ])
      const { document: doc, scene } = splitScene(
        docResponse.document as Record<string, unknown>,
      )
      const serverLayout = (layoutResponse?.layout ?? {}) as Record<string, unknown>
      const {
        layout: hydratedLayout,
        layoutPositions,
        textCards,
        ...normalized
      } = projectStoredDialogue(doc, serverLayout, get)
      const nodeCount = normalized.nodes.filter((n) => n.type !== 'testNode').length

      const layoutRevision = (layoutResponse as { revision: number }).revision ?? 1
      const applied = get().applyLoadResult({
        nodes: normalized.nodes,
        edges: normalized.edges,
        document: doc,
        layout: hydratedLayout,
        metadata: {
          title: 'Dialogue Unity',
          node_count: nodeCount,
          edge_count: normalized.edges.length,
          filename: documentId,
        },
        documentId,
        documentRevision: docResponse.revision,
        layoutRevision,
        loadSeq,
        documentPersisted: true,
        scene,
        canEditDocument: docResponse.capabilities?.can_edit ?? true,
        canDeleteDocument: docResponse.capabilities?.can_delete ?? false,
        isDocumentOwner: docResponse.capabilities?.is_owner ?? false,
      })
      get().normalizeEdgeColors({ skipMarkDirty: true })
      if (applied) {
        void checkJournalRecovery(documentId, get(), get, set).catch((error: unknown) =>
          console.warn('Journal local illisible :', error),
        )
      }
      if (applied && textCards && !hasLayoutPositions(layoutPositions)) {
        persistFirstTextCardsLayout(get, set, documentId, loadSeq)
      }
    } catch (error: unknown) {
      if (get().activeLoadSeq !== loadSeq) return
      console.error('Erreur chargement document:', error)
      set({ isLoading: false })
      throw error
    }
  },

  setDeletingDocument: (deleting) => set({ isDeletingDocument: deleting }),

  setTextCardsMode: (on) => {
    useUiLayoutStore.getState().setTextCards(on)
    const state = get()
    if (!state.layout || state.isLoading || isTextCardsWorkingLayout(state.layout) === on) return
    // Le dialogue ouvert passe d'une vue à l'autre : ses positions sont celles de l'autre clé.
    // Les nœuds restent ceux du store (état « à valider » compris), seules leurs positions changent.
    const persisted = toPersistedLayout(state.layout)
    const layoutBlob = on ? toTextCardsWorkingLayout(persisted) : persisted
    const stored = layoutBlob.nodes as Record<string, { x: number; y: number }> | undefined
    const hasStored = hasLayoutPositions({ nodes: stored })
    let nodes = state.nodes.map((node) => {
      const position = stored?.[node.id]
      return position ? { ...node, position } : node
    })
    if (hasStored) {
      nodes = placeNodesBesideParents(nodes, state.edges, stored, {
        textCards: on,
        direction: textCardsDirection(layoutBlob),
        spacingMode: state.layoutSpacingMode,
      })
    } else if (nodes.length > 1) {
      nodes = normalizeTestBarsAfterLayout(
        autoLayoutForLoad(nodes, state.edges, state.layoutSpacingMode, on),
        state.edges,
      ).nodes
    }
    useGraphViewStore.getState().setDragPositions(null)
    // Un instantané d'annulation porte les positions de l'autre vue : l'historique repart de zéro.
    set({
      nodes,
      layout: mergeLayoutWithNodePositions(layoutBlob, nodes),
      undoStack: [],
      redoStack: [],
    })
    if (on && !hasStored && state.documentPersisted && state.documentId) {
      persistFirstTextCardsLayout(get, set, state.documentId, state.activeLoadSeq)
    }
  },

  resumeJournal: () => {
    const state = get()
    const recovery = state.journalRecovery
    if (!recovery || recovery.documentId !== state.documentId || journalDisabled(state)) return
    const { entry } = recovery
    // Titre, fiche et flags que l'enregistrement perdu ne touchait pas : ceux du serveur restent.
    const document = { ...entry.document }
    if (!entry.dirty.title) {
      const serverTitle = (state.document as Record<string, unknown> | null)?.title
      if (serverTitle === undefined) delete document.title
      else document.title = serverTitle
    }
    const flagBindings = entry.dirty.flags ? entry.flagBindings : state.dialogueFlagBindings
    applyBindingsToDocument(document, flagBindings)
    const projected = projectStoredDialogue(document, entry.layout, get)
    const intentionalCycles = readIntentionalCycleIdsFromLayout(projected.layout)
    // Modification ordinaire : une étape d'annulation, puis l'autosave l'enregistre sur la
    // révision lue, ce qui remplace aussi une version plus récente (conflit annoncé au bandeau).
    get()._pushUndoSnapshot()
    set({
      nodes: projected.nodes,
      edges: projected.edges,
      document,
      layout: projected.layout,
      intentionalCycles,
      ...(entry.dirty.scene ? { scene: entry.scene, sceneDirty: true } : {}),
      ...(entry.dirty.title ? { titleDirty: true } : {}),
      ...(entry.dirty.flags ? { dialogueFlagBindings: entry.flagBindings, flagsDirty: true } : {}),
      dialogueMetadata: {
        ...state.dialogueMetadata,
        node_count: projected.nodes.filter((n) => n.type !== 'testNode').length,
        edge_count: projected.edges.length,
      },
      journalRecovery: null,
    })
    get().markDirty()
  },

  markVersionOrigin: (origin) => {
    const id = openDialogueId(get())
    // Une marque pas encore partie vaut toujours : c'est le même état du serveur qui sera remplacé.
    if (!id || get().canEditDocument === false || get().pendingVersionOrigins[id]) return
    set((state) => ({ pendingVersionOrigins: { ...state.pendingVersionOrigins, [id]: { origin } } }))
  },

  restoreSceneVersion: (version) => {
    const state = get()
    if (!openDialogueId(state) || !state.document || journalDisabled(state)) return null
    const document = cloneJson(version.document)
    const projected = projectStoredDialogue(document, cloneJson(version.layout ?? {}), get)
    const present = new Set(projected.nodes.map((node) => node.id))
    get().endFieldEditBurst()
    get()._pushUndoSnapshot({ withHeader: true })
    const step = get().undoStack.at(-1) ?? null
    useGraphViewStore.getState().setDragPositions(null)
    set({
      nodes: projected.nodes,
      edges: projected.edges,
      document,
      layout: projected.layout,
      intentionalCycles: readIntentionalCycleIdsFromLayout(projected.layout),
      scene: parseSceneSheet(cloneJson(version.scene)),
      sceneDirty: true,
      titleDirty: true,
      dialogueFlagBindings: parseBindingsFromDocument(document),
      flagsDirty: true,
      dialogueMetadata: {
        ...state.dialogueMetadata,
        node_count: projected.nodes.filter((n) => n.type !== 'testNode').length,
        edge_count: projected.edges.length,
      },
      selectedNodeId: state.selectedNodeId && present.has(state.selectedNodeId) ? state.selectedNodeId : null,
      selectedNodeIds: state.selectedNodeIds.filter((id) => present.has(id)),
      documentFieldErrors: [],
      highlightedNodeIds: [],
      highlightedCycleNodes: [],
    })
    get().normalizeEdgeColors({ skipMarkDirty: true })
    get().markVersionOrigin('restore')
    get().markDirty()
    return step
  },

  discardJournalRecovery: () => {
    const recovery = get().journalRecovery
    if (!recovery) return
    set({ journalRecovery: null })
    void discardJournal(recovery.documentId)
  },

  incrementLoadSeq: () => {
    let nextSeq = 0
    set((state) => {
      nextSeq = state.activeLoadSeq + 1
      return {
        activeLoadSeq: nextSeq,
        activeSaveSeq: state.activeSaveSeq + 1,
        isSaving: false,
      }
    })
    return nextSeq
  },

  applyLoadResult: (params) => {
    const { loadSeq, ...rest } = params
    const currentSeq = get().activeLoadSeq
    if (loadSeq !== currentSeq) {
      console.warn(
        `[Persistence] Ignored stale load result (seq ${loadSeq}, current ${currentSeq})`,
      )
      return false
    }

    const intentionalCycles = readIntentionalCycleIdsFromLayout(
      rest.layout as Record<string, unknown>,
    )
    try {
      localStorage.setItem('graph_intentional_cycles', JSON.stringify(intentionalCycles))
    } catch (e) {
      console.warn('[Persistence] localStorage intentional cycles:', e)
    }

    set({
      nodes: rest.nodes,
      edges: rest.edges,
      document: rest.document,
      layout: rest.layout,
      dialogueMetadata: rest.metadata,
      documentId: rest.documentId,
      documentRevision: rest.documentRevision,
      layoutRevision: rest.layoutRevision,
      documentPersisted: rest.documentPersisted ?? false,
      scene: rest.scene ?? null,
      sceneDirty: false,
      canEditDocument: rest.canEditDocument ?? true,
      canDeleteDocument: rest.canDeleteDocument ?? false,
      isDocumentOwner: rest.isDocumentOwner ?? false,
      titleDirty: false,
      flagsDirty: false,
      isDeletingDocument: false,
      dialogueFlagBindings: parseBindingsFromDocument(rest.document as Record<string, unknown>),
      isLoading: false,
      isSaving: false,
      activeSaveSeq: get().activeSaveSeq + 1,
      validationErrors: [],
      loreExplicitValidationSummary: null,
      loreExplicitValidationLoading: false,
      highlightedNodeIds: [],
      highlightedCycleNodes: [],
      journalRecovery: null,
      intentionalCycles,
      hasUnsavedChanges: false,
      lastSaveError: null,
      lastSavedAt: null,
      syncStatus: 'synced',
      lastAckSeq: null,
      undoStack: [],
      redoStack: [],
      historyAnnouncement: null,
      selectedNodeId: null,
      selectedNodeIds: [],
      documentFieldErrors: [],
      graphFilters: {},
      isGenerating: false,
    })
    return true
  },

  saveDialogue: (options) => {
    const performSave = async (
      expectedRevisions?: { document: number; layout: number },
    ): Promise<SaveGraphResponse> => {
      let saveOperationSeq = 0
      set((current) => {
        saveOperationSeq = current.activeSaveSeq + 1
        return {
          activeSaveSeq: saveOperationSeq,
          isSaving: true,
          lastSaveError: null,
          // Une relance hors ligne reste hors ligne tant qu'elle n'a pas abouti : l'indicateur ne
          // clignote pas « ENREGISTREMENT… » toutes les 3 s.
          syncStatus: current.syncStatus === 'offline' ? 'offline' : 'synced',
        }
      })
      get().clearDocumentFieldErrors()
      const state = get()
      const saveLoadSeq = state.activeLoadSeq
      const documentId = state.documentId ?? state.dialogueMetadata.filename ?? null
      if (!documentId || state.document == null) {
        const error = new Error('Aucun document canonique chargé')
        set({
          isSaving: false,
          lastSaveError: error.message,
          syncStatus: 'error',
        })
        throw error
      }

      const snap = get()
      const payload = buildSavePayload(snap)
      // Copie : un conflit y réécrit titre et flags du serveur, le journal garde l'intention locale.
      const doc = { ...payload.document }
      if (documentRequiresChoiceIdMigration(doc)) {
        const error = new Error("Ce dialogue doit être migré avec l'outil de migration choiceId.")
        set({
          isSaving: false,
          lastSaveError: error.message,
          syncStatus: 'error',
        })
        throw error
      }
      const layoutPayload = payload.layout
      const versionMark = snap.pendingVersionOrigins[documentId]
      /** L'état d'avant est gardé par le serveur : la marque a servi, même si l'auteur est parti. */
      const settleVersionMark = () => {
        if (!versionMark || get().pendingVersionOrigins[documentId] !== versionMark) return
        const pendingVersionOrigins = { ...get().pendingVersionOrigins }
        delete pendingVersionOrigins[documentId]
        set({ pendingVersionOrigins })
      }
      const isActiveSave = (): boolean => {
        const current = get()
        const currentId = current.documentId ?? current.dialogueMetadata.filename ?? null
        return (
          currentId === documentId &&
          current.activeLoadSeq === saveLoadSeq &&
          current.activeSaveSeq === saveOperationSeq
        )
      }

      const titleOf = (source: unknown) => (source as Record<string, unknown> | null)?.title
      const nodesOf = (source: unknown) => (source as Record<string, unknown> | null)?.nodes
      /**
       * Titre ou répliques écrits pendant le PUT : la copie envoyée ne doit pas les écraser dans le
       * store, une réponse ajoutée ensuite reprojetterait le graphe depuis ce document en retard.
       */
      const savedDocument = (): Record<string, unknown> => {
        const latestNodes = nodesOf(get().document)
        const editedSince = latestNodes !== nodesOf(state.document) && latestNodes !== doc.nodes
        const saved = editedSince ? { ...doc, nodes: latestNodes } : doc
        const latest = titleOf(get().document)
        if (latest === titleOf(state.document)) return saved
        const next: Record<string, unknown> = { ...saved, title: latest }
        if (latest === undefined) delete next.title
        return next
      }
      /** Titre, fiche et flags envoyés ici et inchangés depuis : ils ne sont plus en attente. */
      const settledHeader = (): Partial<GraphState> => ({
        ...(snap.titleDirty && titleOf(get().document) === titleOf(state.document)
          ? { titleDirty: false }
          : {}),
        ...(snap.flagsDirty && get().dialogueFlagBindings === snap.dialogueFlagBindings
          ? { flagsDirty: false }
          : {}),
        ...(snap.sceneDirty && get().scene === snap.scene ? { sceneDirty: false } : {}),
      })
      const putDocumentAt = async (revision: number, serverDocument?: Record<string, unknown>) => {
        // Titre non touché ici : sur conflit, celui du serveur (renommé dans Édition) prime.
        const serverTitle = serverDocument?.title
        if (
          !snap.titleDirty &&
          !get().titleDirty &&
          typeof serverTitle === 'string' &&
          serverTitle.trim()
        ) {
          doc.title = serverTitle
        }
        // Fiche non touchée ici : celle du serveur est gardée (absente du PUT) et adoptée.
        if (serverDocument && !snap.sceneDirty && !get().sceneDirty && isActiveSave()) {
          set({ scene: parseSceneSheet(serverDocument.scene) })
        }
        // Flags non touchés ici : le renvoi remplace tout le document, il doit donc porter
        // ceux du serveur (ou aucun s'il n'en a plus).
        if (serverDocument && !snap.flagsDirty && !get().flagsDirty) {
          const serverBindings = parseBindingsFromDocument(serverDocument)
          applyBindingsToDocument(doc, serverBindings)
          if (isActiveSave()) set({ dialogueFlagBindings: serverBindings })
        }
        // Brouillon : une saisie en cours (condition à moitié remplie) ne doit pas faire refuser
        // toute la persistance ; l'export Unity garde sa propre validation stricte.
        const body = {
          document: snap.sceneDirty ? { ...doc, scene: snap.scene } : doc,
          revision,
          validationMode: 'draft' as const,
          ...(state.documentPersisted ? { mustExist: true } : {}),
          ...(versionMark ? { versionOrigin: versionMark.origin } : {}),
        }
        return trackRevisionInFlight('document', revision, async () =>
          (options?.keepalive ? await documentsAPI.putDocumentKeepalive(documentId, body) : null) ??
          (await documentsAPI.putDocument(documentId, body)),
        )
      }
      const putLayoutAt = async (revision: number) => {
        const body = { layout: toPersistedLayout(layoutPayload), revision }
        return trackRevisionInFlight('layout', revision, async () =>
          (options?.keepalive ? await documentsAPI.putLayoutKeepalive(documentId, body) : null) ??
          (await documentsAPI.putLayout(documentId, body)),
        )
      }
      const documentRevision = expectedRevisions?.document ?? state.documentRevision ?? 1
      const layoutRevision = expectedRevisions?.layout ?? state.layoutRevision ?? 1
      let failedStage: 'document' | 'layout' = 'document'
      // Avant le PUT et une seule fois : copiée ici, la saisie survit à un plantage de l'onglet.
      // Une reprise proposée garde son entrée tant que l'auteur n'a pas choisi : le même
      // emplacement ne doit être ni réécrit ni effacé par l'enregistrement d'autre chose.
      const journaled =
        !journalDisabled(snap) && get().journalRecovery?.documentId !== documentId
      if (journaled) {
        void writeJournalEntry(
          journalEntryOf(documentId, snap.clientSeq, documentRevision, payload, snap),
        )
      }
      // Le document réserve le quota keepalive avant le layout : c'est lui qu'on ne doit jamais perdre.
      const documentPut = putOverwritingRevisionConflict(putDocumentAt, documentRevision)
      void documentPut.catch(() => undefined)
      // En quittant la page, plus rien ne s'exécute après la réponse du document : le layout part en même temps.
      const earlyLayout = options?.keepalive
        ? putOverwritingRevisionConflict(putLayoutAt, layoutRevision)
        : null
      void earlyLayout?.catch(() => undefined)

      try {
        const { result: docRes, conflicted: replacedNewerVersion } = await documentPut
        settleVersionMark()
        if (!isActiveSave()) {
          return { success: true, filename: documentId } as SaveGraphResponse
        }
        set({
          ...settledHeader(),
          document: savedDocument(),
          documentRevision: docRes.revision,
          documentPersisted: true,
        })
        failedStage = 'layout'
        const { result: layoutRes } = await (earlyLayout ??
          putOverwritingRevisionConflict(putLayoutAt, layoutRevision))
        // Document et layout acquittés : l'entrée de cet enregistrement n'a plus lieu d'être.
        if (journaled) void acknowledgeJournal(documentId, snap.clientSeq)
        if (!isActiveSave()) {
          return { success: true, filename: documentId } as SaveGraphResponse
        }
        const hasNewerChanges = get().clientSeq !== snap.clientSeq
        const { fieldErrors: draftFieldErrors } = extractValidationIssuesFromApiError(
          { response: { data: blockingDraftReport(docRes) } },
          unityNodesFromGraph(snap),
          snap.nodes,
        )
        set({
          document: savedDocument(),
          // Positions remplacées pendant le PUT (annulation, restauration) : celles envoyées ont vieilli.
          ...(get().layout === state.layout ? { layout: layoutPayload } : {}),
          documentRevision: docRes.revision,
          layoutRevision: layoutRes.revision,
          isSaving: false,
          hasUnsavedChanges: hasNewerChanges,
          lastSaveError: null,
          documentFieldErrors: draftFieldErrors,
          lastSavedAt: Date.now(),
          syncStatus: 'synced',
        })
        useGraphViewStore
          .getState()
          .notifyDocumentSaved({ documentId, revision: docRes.revision, source: 'graph' })
        const validateAfterSave = async () => {
          try {
            await get().validateGraph()
          } catch (validationError) {
            console.error('Validation après sauvegarde:', validationError)
          }
        }
        if (isTextCardsWorkingLayout(layoutPayload)) {
          // Cartes de la scène (20.2) : la validation ne retient pas la saisie.
          quietValidation.schedule(() => {
            // La saisie a repris (le prochain enregistrement replanifie), ou le graphe a été
            // vidé ou remplacé : ne rien lancer.
            const current = get()
            const currentId = current.documentId ?? current.dialogueMetadata.filename ?? null
            if (
              current.activeLoadSeq === saveLoadSeq &&
              currentId === documentId &&
              !current.hasUnsavedChanges
            ) {
              void validateAfterSave()
            }
          })
        } else {
          await validateAfterSave()
        }
        return {
          success: true,
          filename: documentId,
          replacedNewerVersion,
          titleChanged: snap.titleDirty,
        } as SaveGraphResponse
      } catch (error) {
        if (!isActiveSave()) {
          throw error
        }
        if (isDeletedDocumentError(error)) {
          set({ isSaving: false, lastSaveError: DELETED_DIALOGUE_MESSAGE, syncStatus: 'error' })
          throw error
        }
        const serverRevision = revisionConflictOf(error)
        if (serverRevision !== null) {
          set(
            failedStage === 'document'
              ? { documentRevision: serverRevision }
              : { layoutRevision: serverRevision },
          )
        }
        const { fieldErrors, userMessage } = applySaveFieldValidationErrors(get, set, error)
        set({
          isSaving: false,
          lastSaveError: fieldErrors.length > 0 ? null : userMessage,
          syncStatus: isNetworkSaveError(error) ? 'offline' : 'error',
        })
        throw error
      }
    }
    const previousQueue = saveQueue
    let saveOperation: Promise<SaveGraphResponse>
    if (options?.keepalive && previousQueue) {
      // En quittant la page, rien ne s'exécutera après la sauvegarde en vol : on part tout de suite,
      // sur les révisions qu'elle produira.
      const current = get()
      saveOperation = performSave({
        document:
          revisionsInFlight.document !== null
            ? revisionsInFlight.document + 1
            : (current.documentRevision ?? 1),
        layout:
          revisionsInFlight.layout !== null
            ? revisionsInFlight.layout + 1
            : (current.layoutRevision ?? 1),
      })
    } else {
      saveOperation = previousQueue ? previousQueue.then(() => performSave()) : performSave()
    }
    const queueTail = Promise.all([previousQueue, saveOperation]).then(
      () => undefined,
      () => undefined,
    )
    saveQueue = queueTail
    void queueTail.then(() => {
      if (saveQueue === queueTail) {
        saveQueue = null
      }
    })
    return saveOperation
  },

  exportToUnity: (opts?: { keepStatusForDraft?: boolean }) => {
    const state = get()
    const keepStatus = opts?.keepStatusForDraft === true
    const doc = graphToDocument(state.nodes, state.edges) as {
      schemaVersion: string
      nodes: Array<Record<string, unknown>>
    }
    if (!keepStatus) {
      for (const n of doc.nodes) {
        if (n && typeof n === 'object' && 'status' in n) {
          delete n.status
        }
      }
    }
    return JSON.stringify(doc, null, 2)
  },
})
