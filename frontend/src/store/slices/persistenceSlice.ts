/**
 * Slice persistance du store graphe.
 * Gère le chargement (loadDialogueByDocumentId) et la sauvegarde (saveDialogue).
 */
import type { StateCreator } from 'zustand'
import type { GraphState, SentSave, StoredScene, VersionMark } from '../types/graphState'
import type { SaveGraphResponse } from '../../types/graph'
import * as documentsAPI from '../../api/documents'
import { documentToGraph } from '../../utils/documentToGraph'
import { createQuietTask, QUIET_WORK_DELAY_MS } from '../../utils/quietWork'
import {
  mergeLayoutWithNodePositions,
  toPersistedLayout,
  toTextCardsWorkingLayout,
} from '../../utils/syncDocLayout'
import { textCardsDirection } from '../../utils/textCardLayout'
import { documentRequiresChoiceIdMigration } from '../../utils/graphNormalizers'
import { readIntentionalCycleIdsFromLayout } from '../../utils/layoutIntentionalCycles'
import { parseBindingsFromDocument } from '../../utils/dialogueFlagBindings'
import { getErrorMessage } from '../../types/errors'
import { useGraphViewStore } from '../graphViewStore'
import {
  blockingDraftReport,
  extractValidationIssuesFromApiError,
  type DocumentFieldError,
} from '../../utils/documentValidationFieldErrors'
import {
  acknowledgeJournal,
  discardJournal,
  isJournaled,
  readJournalEntry,
  writeJournalEntry,
  type JournalEntry,
  type JournalKey,
} from '../../utils/graphJournal'
import { useAuthStore } from '../authStore'
import { parseSceneSheet } from '../../utils/sceneSheet'
import { cloneJson } from '../../utils/cloneJson'
import { randomUuid } from '../../utils/randomId'
import { sameJson } from '../../utils/sameJson'
import { mergeScene, remoteChanges, type RemoteChanges } from '../../utils/sceneMerge'
import {
  changesFromLayout,
  changesFromServer,
  markAfterMerge,
  mergeablePayload,
  mergeableStored,
  payloadOf,
  rebaseOpenScene,
} from '../../utils/sceneRebase'
import { openDialogueId } from '../utils/dialogueOrigin'
import { isNetworkSaveError } from '../../utils/graphSaveStatus'
import {
  buildSavePayload,
  layoutToSave,
  unityNodesFromGraph,
  type SavePayload,
} from '../../utils/graphSavePayload'
import {
  hasLayoutPositions,
  normalizeGraphForLoad,
  projectStoredDialogue,
  splitScene,
  storedLayoutAsPersisted,
} from '../../utils/storedDialogueProjection'
import {
  DELETED_DIALOGUE_MESSAGE,
  documentConflictOf,
  isDeletedDocumentError,
  isRefusedSave,
  layoutConflictOf,
  type DocumentConflict,
} from '../../utils/documentSaveErrors'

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
  if (cannotWrite(state) || !state.layout) return
  const layout = toPersistedLayout(layoutToSave(state))
  void trackAcknowledgedLayout(get, set, documentId, loadSeq, layout, () =>
    documentsAPI.putLayout(documentId, { layout, revision: state.layoutRevision ?? 1 }),
  )
    .then(({ revision }) => {
      if (get().activeLoadSeq === loadSeq && get().documentId === documentId) {
        set({ layoutRevision: revision })
      }
    })
    .catch((error: unknown) => console.warn('Disposition des cartes non enregistrée :', error))
}

function journalEntryOf(
  key: JournalKey,
  baseRevision: number,
  payload: SavePayload,
  state: GraphState,
): JournalEntry {
  return {
    ...key,
    seq: state.clientSeq,
    baseRevision,
    base: state.acknowledgedScene,
    sentSaveIds: state.unansweredSaves.map(({ saveId }) => saveId),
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
function cannotWrite(state: GraphState): boolean {
  return state.canEditDocument === false || useAuthStore.getState().user?.role === 'guest'
}

/** Entrée de journal du compte ouvert pour cette scène. */
function journalKeyOf(state: GraphState, documentId: string): JournalKey | null {
  const userId = useAuthStore.getState().user?.id
  return userId && !cannotWrite(state) ? { userId, documentId } : null
}

/**
 * Où copier la saisie ; `null` tant qu'une reprise proposée à ce compte y attend sa réponse : son
 * entrée ne doit être ni réécrite ni effacée par l'enregistrement d'autre chose.
 */
function freeJournalKeyOf(state: GraphState, documentId: string): JournalKey | null {
  const key = journalKeyOf(state, documentId)
  const proposed = state.journalRecovery?.entry
  return proposed?.documentId === documentId && proposed.userId === key?.userId ? null : key
}

/**
 * Entrée de journal de l'état courant, si une saisie non acquittée doit y être copiée : document
 * ouvert, modifiable, sans reprise en attente. `null` sinon. Même contenu que l'enregistrement.
 */
export function pendingJournalEntry(state: GraphState): JournalEntry | null {
  const documentId = state.documentId
  if (!documentId || !state.hasUnsavedChanges) return null
  const key = freeJournalKeyOf(state, documentId)
  if (!key) return null
  const baseRevision = state.documentRevision ?? 1
  if (isJournaled(key, state.clientSeq, baseRevision)) return null
  return journalEntryOf(key, baseRevision, buildSavePayload(state), state)
}

/**
 * Ouverture d'une scène : un journal identique au serveur est effacé (déjà acquitté) ; différent,
 * il est proposé à la reprise, jamais appliqué ni jeté en silence.
 */
async function checkJournalRecovery(
  documentId: string,
  serverSaveId: string | null | undefined,
  loaded: GraphState,
  get: () => GraphState,
  set: (partial: Partial<GraphState>) => void,
): Promise<void> {
  const key = journalKeyOf(loaded, documentId)
  if (!key) return
  const entry = await readJournalEntry(key)
  if (!entry) return
  const current = get()
  if (current.activeLoadSeq !== loaded.activeLoadSeq || current.documentId !== documentId) return
  const payload = buildSavePayload(loaded)
  const contentMatches = journalContentMatches(entry, payload)
  if (contentMatches && sameJson(entry.layout, toPersistedLayout(payload.layout))) {
    await discardJournal(key)
    return
  }
  // Le serveur a pu avancer par un envoi de cette même saisie, ou d'une saisie d'avant : ce n'est
  // pas une modification faite ailleurs, et la reprise part de lui.
  const sentFromHere = Boolean(serverSaveId && entry.sentSaveIds?.includes(serverSaveId))
  const conflict =
    (loaded.documentRevision ?? 1) > entry.baseRevision && !contentMatches && !sentFromHere
  set({
    journalRecovery: {
      documentId,
      entry,
      conflict,
      base: conflict ? (entry.base ?? null) : loaded.acknowledgedScene,
    },
  })
}

function applySaveFieldValidationErrors(
  get: () => GraphState,
  error: unknown,
): { fieldErrors: DocumentFieldError[]; unmappedMessages: string[] } {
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
  return { fieldErrors, unmappedMessages }
}

/** Relances d'un même enregistrement : chacune répond à une écriture de l'autre version. */
const MAX_CONFLICTS_PER_SAVE = 5

/** Envois sans réponse gardés pour reconnaître les nôtres ; au-delà, la fusion les traite en autre version. */
const MAX_UNANSWERED_SAVES = 50

/** Disposition du serveur ; une scène qui n'en a pas encore n'est pas une erreur. */
async function readStoredLayout(
  documentId: string,
): Promise<{ layout: Record<string, unknown>; revision: number }> {
  try {
    const { layout, revision } = await documentsAPI.getLayout(documentId)
    return { layout: layout ?? {}, revision: revision ?? 1 }
  } catch (error) {
    if ((error as { response?: { status?: number } })?.response?.status !== 404) throw error
    return { layout: {}, revision: 1 }
  }
}

/** Graphe remplacé d'un bloc (reprise, restauration, fusion) et ce qui en dépend. */
function replacedGraph(
  state: GraphState,
  graph: Pick<GraphState, 'nodes' | 'edges'> & {
    document: Record<string, unknown>
    layout: Record<string, unknown>
  },
): Partial<GraphState> {
  const present = new Set(graph.nodes.map((node) => node.id))
  return {
    nodes: graph.nodes,
    edges: graph.edges,
    document: graph.document,
    layout: graph.layout,
    intentionalCycles: readIntentionalCycleIdsFromLayout(graph.layout),
    dialogueMetadata: {
      ...state.dialogueMetadata,
      node_count: graph.nodes.filter((n) => n.type !== 'testNode').length,
      edge_count: graph.edges.length,
    },
    selectedNodeId: state.selectedNodeId && present.has(state.selectedNodeId) ? state.selectedNodeId : null,
    selectedNodeIds: state.selectedNodeIds.filter((id) => present.has(id)),
  }
}

/**
 * La scène ouverte reçoit ce que l'autre version a changé, sous la saisie en cours. Pas d'étape
 * d'annulation : ce n'est pas un geste de l'auteur, et les étapes d'avant le rejouent
 * (`rebaseSnapshot`).
 */
function mergeIntoOpenScene(
  get: () => GraphState,
  set: (partial: Partial<GraphState>) => void,
  documentId: string,
  remote: RemoteChanges,
): void {
  const state = get()
  const { graph, merged, report } = rebaseOpenScene(state, remote)
  const mark = markAfterMerge(state.pendingVersionOrigins[documentId], remote, report)
  set({
    ...replacedGraph(state, graph),
    scene: merged.scene,
    dialogueFlagBindings: merged.flags,
    remoteChanges: [...state.remoteChanges, remote],
    ...(mark ? { pendingVersionOrigins: { ...state.pendingVersionOrigins, [documentId]: mark } } : {}),
  })
  get().normalizeEdgeColors({ skipMarkDirty: true })
}

export type PersistenceSlice = Pick<
  GraphState,
  | 'loadDialogueByDocumentId'
  | 'loadDialogueFromRawJson'
  | 'saveDialogue'
  | 'incrementLoadSeq'
  | 'applyLoadResult'
  | 'setDeletingDocument'
  | 'resumeJournal'
  | 'discardJournalRecovery'
  | 'markVersionOrigin'
  | 'restoreSceneVersion'
>

let saveQueue: Promise<void> | null = null

/** La validation qui suit un enregistrement attend une pause (20.2) : elle ne retient pas la saisie. */
const quietValidation = createQuietTask(QUIET_WORK_DELAY_MS)

/** Révision envoyée par chaque PUT en vol : celle qu'une sauvegarde keepalive doit attendre + 1. */
const revisionsInFlight: { document: number | null; layout: number | null } = {
  document: null,
  layout: null,
}
/** `saveId` du dernier PUT de document parti : la révision devinée ne vaut que s'il l'a écrite. */
let lastSentSaveId = ''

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

/** PUT de layout partis, toutes scènes confondues, et ceux encore en vol. */
const layoutPuts = { started: 0, inFlight: 0 }

/** Rend de quoi vérifier, plus tard, qu'aucun PUT de layout n'était en vol ni n'est parti depuis. */
function watchLayoutPuts(): () => boolean {
  const { started, inFlight } = layoutPuts
  return () => inFlight === 0 && layoutPuts.started === started
}

/**
 * Suit un PUT de layout dans `acknowledgedLayout`. Pendant l'envoi, après un échec ou quand deux
 * envois se croisent, on ne sait plus ce que le serveur tient : la valeur reste `null`.
 */
async function trackAcknowledgedLayout<T>(
  get: () => GraphState,
  set: (partial: Partial<GraphState>) => void,
  documentId: string,
  loadSeq: number,
  layout: Record<string, unknown>,
  put: () => Promise<T>,
): Promise<T> {
  const isStillOpen = () => openDialogueId(get()) === documentId && get().activeLoadSeq === loadSeq
  layoutPuts.started += 1
  const undisturbed = watchLayoutPuts()
  layoutPuts.inFlight += 1
  if (isStillOpen()) set({ acknowledgedLayout: null })
  try {
    const result = await put()
    if (isStillOpen()) {
      const { acknowledgedScene } = get()
      set({
        ...(undisturbed() ? { acknowledgedLayout: layout } : {}),
        ...(acknowledgedScene ? { acknowledgedScene: { ...acknowledgedScene, layout } } : {}),
      })
    }
    return result
  } finally {
    layoutPuts.inFlight -= 1
  }
}

export const createPersistenceSlice: StateCreator<GraphState, [], [], PersistenceSlice> = (
  set,
  get,
) => ({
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
      const workingLayout = toTextCardsWorkingLayout(serverLayout)
      const storedNodes = workingLayout.nodes as Record<string, { x: number; y: number }> | undefined
      if (storedNodes && typeof storedNodes === 'object' && Object.keys(storedNodes).length > 0) {
        layoutPositions = { nodes: storedNodes }
      }

      const { nodes: projectedNodes, edges: projectedEdges } = documentToGraph(doc, layoutPositions)
      const normalized = normalizeGraphForLoad(
        projectedNodes,
        projectedEdges,
        get().layoutSpacingMode,
        layoutPositions,
        textCardsDirection(workingLayout),
      )
      const layoutBlob = mergeLayoutWithNodePositions(workingLayout, normalized.nodes)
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
        acknowledgedScene: { document: doc, scene, layout: storedLayoutAsPersisted(serverLayout) },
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

  loadDialogueByDocumentId: async (documentId: string) => {
    const loadSeq = get().activeLoadSeq
    const noLayoutPutSince = watchLayoutPuts()
    set({ isLoading: true })
    try {
      const [docResponse, layoutResponse] = await Promise.all([
        documentsAPI.getDocument(documentId),
        readStoredLayout(documentId),
      ])
      const { document: doc, scene } = splitScene(
        docResponse.document as Record<string, unknown>,
      )
      const serverLayout = layoutResponse.layout
      const storedLayout = storedLayoutAsPersisted(serverLayout)
      const {
        layout: hydratedLayout,
        layoutPositions,
        ...normalized
      } = projectStoredDialogue(doc, serverLayout, get().layoutSpacingMode)
      const nodeCount = normalized.nodes.filter((n) => n.type !== 'testNode').length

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
        layoutRevision: layoutResponse.revision,
        acknowledgedLayout:
          noLayoutPutSince() && hasLayoutPositions(layoutPositions) ? storedLayout : null,
        acknowledgedScene: { document: doc, scene, layout: storedLayout },
        loadSeq,
        documentPersisted: true,
        scene,
        canEditDocument: docResponse.capabilities?.can_edit ?? true,
        canDeleteDocument: docResponse.capabilities?.can_delete ?? false,
        isDocumentOwner: docResponse.capabilities?.is_owner ?? false,
      })
      get().normalizeEdgeColors({ skipMarkDirty: true })
      if (applied) {
        void checkJournalRecovery(documentId, docResponse.saveId, get(), get, set).catch((error: unknown) =>
          console.warn('Journal local illisible :', error),
        )
      }
      if (applied && !hasLayoutPositions(layoutPositions)) {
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

  resumeJournal: () => {
    const state = get()
    const recovery = state.journalRecovery
    if (!recovery || recovery.documentId !== state.documentId) return
    const { documentId } = recovery
    if (journalKeyOf(state, documentId)?.userId !== recovery.entry.userId) return
    const { entry, base, conflict } = recovery
    const lost: SavePayload = {
      document: entry.document,
      scene: entry.scene,
      layout: toTextCardsWorkingLayout(entry.layout),
      flagBindings: entry.flagBindings,
    }
    const before = mergeableStored(base)
    if (!base && entry.dirty) {
      // Sans base, tout écart passerait pour écrit ici : ce que l'entrée ne modifiait pas y reste neutre.
      if (!entry.dirty.title) before.title = entry.document.title as string | undefined
      if (!entry.dirty.scene) before.scene = entry.scene
      if (!entry.dirty.flags) before.flags = entry.flagBindings
    }
    const remote = remoteChanges(before, mergeablePayload(buildSavePayload(state)))
    const { scene: merged, report } = mergeScene(mergeablePayload(lost), remote)
    const payload = payloadOf(merged)
    const projected = projectStoredDialogue(payload.document, merged.layout, state.layoutSpacingMode)
    const mark = conflict
      ? markAfterMerge(state.pendingVersionOrigins[documentId], remote, report)
      : undefined
    // Modification ordinaire : une étape d'annulation, puis l'autosave l'enregistre.
    get()._pushUndoSnapshot()
    set({
      ...replacedGraph(state, { ...projected, document: payload.document }),
      scene: merged.scene,
      dialogueFlagBindings: merged.flags,
      sceneDirty: state.sceneDirty || !sameJson(merged.scene, state.scene),
      titleDirty: state.titleDirty || merged.title !== state.document?.title,
      flagsDirty: state.flagsDirty || !sameJson(merged.flags, state.dialogueFlagBindings),
      ...(mark
        ? { pendingVersionOrigins: { ...state.pendingVersionOrigins, [documentId]: mark } }
        : {}),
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
    if (!openDialogueId(state) || !state.document || cannotWrite(state)) return null
    const document = cloneJson(version.document)
    const projected = projectStoredDialogue(document, cloneJson(version.layout ?? {}), state.layoutSpacingMode)
    get().endFieldEditBurst()
    get()._pushUndoSnapshot({ withHeader: true })
    const step = get().undoStack.at(-1) ?? null
    useGraphViewStore.getState().setDragPositions(null)
    set({
      ...replacedGraph(state, { ...projected, document }),
      scene: parseSceneSheet(cloneJson(version.scene)),
      sceneDirty: true,
      titleDirty: true,
      dialogueFlagBindings: parseBindingsFromDocument(document),
      flagsDirty: true,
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
    void discardJournal(recovery.entry)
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
      acknowledgedLayout: rest.acknowledgedLayout ?? null,
      acknowledgedScene: rest.acknowledgedScene ?? null,
      unansweredSaves: [],
      remoteChanges: [],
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
      highlightedNodeIds: [],
      highlightedCycleNodes: [],
      journalRecovery: null,
      intentionalCycles,
      hasUnsavedChanges: false,
      lastSaveError: null,
      lastSavedAt: null,
      syncStatus: 'synced',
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
    const performSave = async (expected?: {
      document: number
      layout: number
      afterSaveId?: string
    }): Promise<SaveGraphResponse> => {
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
      const refuse = (message: string) => {
        set({ isSaving: false, lastSaveError: message, syncStatus: 'error' })
        return new Error(message)
      }
      const saveLoadSeq = get().activeLoadSeq
      const documentId = openDialogueId(get())
      if (!documentId || get().document == null) throw refuse('Aucun document canonique chargé')

      // Instantané de l'envoi : repris de la scène ouverte après chaque fusion, saisie comprise.
      let snap = get()
      let payload = buildSavePayload(snap)
      if (documentRequiresChoiceIdMigration(payload.document)) {
        throw refuse("Ce dialogue doit être migré avec l'outil de migration choiceId.")
      }
      let versionMark: VersionMark | undefined = snap.pendingVersionOrigins[documentId]
      let documentRevision = expected?.document ?? snap.documentRevision ?? 1
      let layoutRevision = expected?.layout ?? snap.layoutRevision ?? 1
      let afterSaveId = expected?.afterSaveId

      const isSceneOpen = (): boolean =>
        openDialogueId(get()) === documentId && get().activeLoadSeq === saveLoadSeq
      const isActiveSave = (): boolean => isSceneOpen() && get().activeSaveSeq === saveOperationSeq
      const updateIfOpen = (partial: Partial<GraphState>) => {
        if (isSceneOpen()) set(partial)
      }

      /** L'état d'avant est gardé par le serveur : la marque a servi, même si l'auteur est parti. */
      const settleVersionMark = () => {
        const mark = snap.pendingVersionOrigins[documentId]
        if (!mark || get().pendingVersionOrigins[documentId] !== mark) return
        const pendingVersionOrigins = { ...get().pendingVersionOrigins }
        delete pendingVersionOrigins[documentId]
        set({ pendingVersionOrigins })
      }

      const titleOf = (source: unknown) => (source as Record<string, unknown> | null)?.title
      const nodesOf = (source: unknown) => (source as Record<string, unknown> | null)?.nodes
      /**
       * Titre ou répliques écrits pendant le PUT : la copie envoyée ne doit pas les écraser dans le
       * store, une réponse ajoutée ensuite reprojetterait le graphe depuis ce document en retard.
       */
      const savedDocument = (): Record<string, unknown> => {
        const latestNodes = nodesOf(get().document)
        const editedSince =
          latestNodes !== nodesOf(snap.document) && latestNodes !== payload.document.nodes
        const saved = editedSince ? { ...payload.document, nodes: latestNodes } : payload.document
        const latest = titleOf(get().document)
        if (latest === titleOf(snap.document)) return saved
        const next: Record<string, unknown> = { ...saved, title: latest }
        if (latest === undefined) delete next.title
        return next
      }
      /** Titre, fiche et flags envoyés ici et inchangés depuis : ils ne sont plus en attente. */
      const settledHeader = (): Partial<GraphState> => ({
        ...(snap.titleDirty && titleOf(get().document) === titleOf(snap.document)
          ? { titleDirty: false }
          : {}),
        ...(snap.flagsDirty && get().dialogueFlagBindings === snap.dialogueFlagBindings
          ? { flagsDirty: false }
          : {}),
        ...(snap.sceneDirty && get().scene === snap.scene ? { sceneDirty: false } : {}),
      })

      const putDocument = async () => {
        const saveId = randomUuid()
        const sent: SentSave = {
          saveId,
          document: payload.document,
          scene: snap.sceneDirty ? payload.scene : (snap.acknowledgedScene?.scene ?? null),
        }
        // Brouillon : une saisie en cours (condition à moitié remplie) ne doit pas faire refuser
        // toute la persistance ; l'export Unity garde sa propre validation stricte.
        const body = {
          document: snap.sceneDirty ? { ...payload.document, scene: payload.scene } : payload.document,
          revision: documentRevision,
          validationMode: 'draft' as const,
          ...(snap.documentPersisted ? { mustExist: true } : {}),
          ...(versionMark ? { versionOrigin: versionMark.origin } : {}),
          saveId,
          ...(afterSaveId ? { afterSaveId } : {}),
        }
        lastSentSaveId = saveId
        updateIfOpen({ unansweredSaves: [...get().unansweredSaves, sent].slice(-MAX_UNANSWERED_SAVES) })
        try {
          const response = await trackRevisionInFlight('document', documentRevision, async () =>
            (options?.keepalive ? await documentsAPI.putDocumentKeepalive(documentId, body) : null) ??
            (await documentsAPI.putDocument(documentId, body)),
          )
          const { acknowledgedScene, unansweredSaves } = get()
          updateIfOpen({
            acknowledgedScene: {
              document: sent.document,
              scene: sent.scene,
              layout: acknowledgedScene?.layout ?? {},
            },
            unansweredSaves: unansweredSaves.slice(unansweredSaves.indexOf(sent) + 1),
          })
          return response
        } catch (error) {
          if (isRefusedSave(error)) {
            updateIfOpen({ unansweredSaves: get().unansweredSaves.filter((save) => save !== sent) })
          }
          throw error
        }
      }

      const isLayoutAcknowledged = () =>
        sameJson(get().acknowledgedLayout, toPersistedLayout(payload.layout))
      const saveLayout = async () => {
        for (let conflicts = 0; ; conflicts += 1) {
          const body = { layout: toPersistedLayout(payload.layout), revision: layoutRevision }
          try {
            return await trackAcknowledgedLayout(get, set, documentId, saveLoadSeq, body.layout, () =>
              trackRevisionInFlight('layout', layoutRevision, async () =>
                (options?.keepalive ? await documentsAPI.putLayoutKeepalive(documentId, body) : null) ??
                (await documentsAPI.putLayout(documentId, body)),
              ),
            )
          } catch (error) {
            const conflict = layoutConflictOf(error)
            if (!conflict || conflicts >= MAX_CONFLICTS_PER_SAVE) throw error
            const stored = storedLayoutAsPersisted(conflict.layout)
            const { acknowledgedScene } = get()
            const remote = changesFromLayout(
              (isSceneOpen() ? acknowledgedScene : snap.acknowledgedScene)?.layout ?? {},
              stored,
            )
            payload = {
              ...payload,
              layout: payloadOf(mergeScene(mergeablePayload(payload), remote).scene).layout,
            }
            layoutRevision = conflict.revision
            if (isSceneOpen()) {
              mergeIntoOpenScene(get, set, documentId, remote)
              set({
                layoutRevision,
                ...(acknowledgedScene
                  ? { acknowledgedScene: { ...acknowledgedScene, layout: stored } }
                  : {}),
              })
            }
          }
        }
      }

      // Avant le PUT : copiée ici, la saisie survit à un plantage de l'onglet.
      const journalKey = freeJournalKeyOf(snap, documentId)
      const writeJournal = () => {
        if (journalKey) {
          void writeJournalEntry(journalEntryOf(journalKey, documentRevision, payload, snap))
        }
      }

      /**
       * 409 : la saisie est réunie à la version du serveur et repart d'elle. Faux si un
       * enregistrement plus récent de la même scène (page quittée) s'en charge déjà.
       */
      const mergeServerVersion = async (conflict: DocumentConflict): Promise<boolean> => {
        const noLayoutPutSince = watchLayoutPuts()
        const storedLayout = await readStoredLayout(documentId)
        if (isSceneOpen() && !isActiveSave()) return false
        const { document, scene } = splitScene(conflict.document)
        const server: StoredScene = {
          document,
          scene,
          layout: storedLayoutAsPersisted(storedLayout.layout),
        }
        const base = isSceneOpen() ? get() : snap
        const remote = changesFromServer(
          server,
          conflict.saveId,
          base.acknowledgedScene,
          base.unansweredSaves,
        )
        documentRevision = conflict.revision
        layoutRevision = storedLayout.revision
        afterSaveId = undefined
        if (isSceneOpen()) {
          mergeIntoOpenScene(get, set, documentId, remote)
          set({
            documentRevision,
            layoutRevision,
            acknowledgedScene: server,
            acknowledgedLayout: noLayoutPutSince() ? server.layout : null,
            unansweredSaves: [],
          })
          snap = get()
          payload = buildSavePayload(snap)
          versionMark = snap.pendingVersionOrigins[documentId]
        } else {
          // Scène quittée pendant l'envoi : le graphe en montre une autre, la fusion s'en passe.
          const { scene: merged, report } = mergeScene(mergeablePayload(payload), remote)
          payload = payloadOf(merged)
          versionMark = markAfterMerge(versionMark, remote, report)
          snap = { ...snap, acknowledgedScene: server, unansweredSaves: [] }
        }
        return true
      }

      writeJournal()
      // Le document réserve le quota keepalive avant le layout : c'est lui qu'on ne doit jamais perdre.
      let documentPut = putDocument()
      void documentPut.catch(() => undefined)
      // En quittant la page, plus rien ne s'exécute après la réponse du document : le layout part en même temps.
      let earlyLayout = options?.keepalive && !isLayoutAcknowledged() ? saveLayout() : null
      void earlyLayout?.catch(() => undefined)

      try {
        let docRes: Awaited<typeof documentPut> | null = null
        for (let conflicts = 0; docRes === null; conflicts += 1) {
          try {
            docRes = await documentPut
          } catch (error) {
            const conflict = documentConflictOf(error)
            if (!conflict || conflicts >= MAX_CONFLICTS_PER_SAVE) throw error
            await earlyLayout?.catch(() => undefined)
            earlyLayout = null
            if (!(await mergeServerVersion(conflict))) {
              return { success: true, filename: documentId } as SaveGraphResponse
            }
            writeJournal()
            documentPut = putDocument()
          }
        }
        settleVersionMark()
        const outcome = {
          success: true,
          filename: documentId,
          ...(versionMark?.merge
            ? { merge: versionMark.merge, title: titleOf(payload.document) }
            : {}),
        } as SaveGraphResponse
        if (!isActiveSave()) return outcome
        set({
          ...settledHeader(),
          document: savedDocument(),
          documentRevision: docRes.revision,
          documentPersisted: true,
        })
        const layoutRes =
          earlyLayout || !isLayoutAcknowledged() ? await (earlyLayout ?? saveLayout()) : null
        // Document et layout acquittés : l'entrée de cet enregistrement n'a plus lieu d'être.
        if (journalKey) void acknowledgeJournal(journalKey, snap.clientSeq)
        if (!isActiveSave()) return outcome
        const hasNewerChanges = get().clientSeq !== snap.clientSeq
        const { fieldErrors: draftFieldErrors } = extractValidationIssuesFromApiError(
          { response: { data: blockingDraftReport(docRes) } },
          unityNodesFromGraph(snap),
          snap.nodes,
        )
        const { revision } = docRes
        set({
          document: savedDocument(),
          // Positions remplacées pendant le PUT (annulation, restauration) : celles envoyées ont vieilli.
          ...(get().layout === snap.layout ? { layout: payload.layout } : {}),
          documentRevision: revision,
          ...(layoutRes ? { layoutRevision: layoutRes.revision } : {}),
          isSaving: false,
          hasUnsavedChanges: hasNewerChanges,
          lastSaveError: null,
          documentFieldErrors: draftFieldErrors,
          lastSavedAt: Date.now(),
          syncStatus: 'synced',
        })
        useGraphViewStore.getState().notifyDocumentSaved({ documentId, revision })
        quietValidation.schedule(async () => {
          // La saisie a repris (le prochain enregistrement replanifie), ou le graphe a été
          // vidé ou remplacé : ne rien lancer.
          if (!isSceneOpen() || get().hasUnsavedChanges) return
          try {
            await get().validateGraph()
          } catch (validationError) {
            console.error('Validation après sauvegarde:', validationError)
          }
        })
        return { ...outcome, titleChanged: snap.titleDirty }
      } catch (error) {
        if (!isActiveSave()) {
          throw error
        }
        if (isDeletedDocumentError(error)) {
          set({ isSaving: false, lastSaveError: DELETED_DIALOGUE_MESSAGE, syncStatus: 'error' })
          throw error
        }
        const { fieldErrors, unmappedMessages } = applySaveFieldValidationErrors(get, error)
        set({
          isSaving: false,
          lastSaveError:
            fieldErrors.length > 0 ? null : (unmappedMessages[0] ?? getErrorMessage(error)),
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
        ...(revisionsInFlight.document !== null ? { afterSaveId: lastSentSaveId } : {}),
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
})
