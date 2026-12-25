/**
 * Slice persistance du store graphe.
 * Gère le chargement (loadDialogueByDocumentId) et la sauvegarde (saveDialogue).
 */
import type { StateCreator } from 'zustand'
import type { GraphState } from '../types/graphState'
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
import {
  applyBindingsToDocument,
  parseBindingsFromDocument,
} from '../../utils/dialogueFlagBindings'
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
} from '../../utils/graphJournal'
import { useAuthStore } from '../authStore'
import { parseSceneSheet } from '../../utils/sceneSheet'
import { cloneJson } from '../../utils/cloneJson'
import { sameJson } from '../../utils/sameJson'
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
  conflictDocumentOf,
  DELETED_DIALOGUE_MESSAGE,
  isDeletedDocumentError,
  revisionConflictOf,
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
  if (state.canEditDocument === false || useAuthStore.getState().user?.role === 'guest' || !state.layout) {
    return
  }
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
  set({
    journalRecovery: {
      documentId,
      entry,
      // Le serveur a pu avancer par le PUT du document de cet enregistrement même (layout
      // jamais acquitté) : seul un contenu différent dit qu'il a été modifié ailleurs.
      conflict: (loaded.documentRevision ?? 1) > entry.baseRevision && !contentMatches,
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

/** Auteur unique : le graphe ouvert l'emporte sur une révision serveur plus récente. */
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
    if (undisturbed() && isStillOpen()) set({ acknowledgedLayout: layout })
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
        ...normalized
      } = projectStoredDialogue(doc, serverLayout, get().layoutSpacingMode)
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
        acknowledgedLayout:
          noLayoutPutSince() && hasLayoutPositions(layoutPositions)
            ? storedLayoutAsPersisted(serverLayout)
            : null,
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
    const projected = projectStoredDialogue(document, entry.layout, state.layoutSpacingMode)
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
    const projected = projectStoredDialogue(document, cloneJson(version.layout ?? {}), state.layoutSpacingMode)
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
      acknowledgedLayout: rest.acknowledgedLayout ?? null,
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
      const persistedLayout = toPersistedLayout(layoutPayload)
      const isLayoutAcknowledged = () => sameJson(get().acknowledgedLayout, persistedLayout)
      const putLayoutAt = async (revision: number) => {
        const body = { layout: persistedLayout, revision }
        return trackRevisionInFlight('layout', revision, async () =>
          (options?.keepalive ? await documentsAPI.putLayoutKeepalive(documentId, body) : null) ??
          (await documentsAPI.putLayout(documentId, body)),
        )
      }
      const documentRevision = expectedRevisions?.document ?? state.documentRevision ?? 1
      const layoutRevision = expectedRevisions?.layout ?? state.layoutRevision ?? 1
      const saveLayout = async () => {
        const { result } = await trackAcknowledgedLayout(
          get,
          set,
          documentId,
          saveLoadSeq,
          persistedLayout,
          () => putOverwritingRevisionConflict(putLayoutAt, layoutRevision),
        )
        return result
      }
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
      const earlyLayout = options?.keepalive && !isLayoutAcknowledged() ? saveLayout() : null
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
        // Document modifié ailleurs : sa disposition l'est peut-être aussi, celle du graphe ouvert
        // l'emporte avec lui.
        const layoutRes =
          earlyLayout || replacedNewerVersion || !isLayoutAcknowledged()
            ? await (earlyLayout ?? saveLayout())
            : null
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
          ...(layoutRes ? { layoutRevision: layoutRes.revision } : {}),
          isSaving: false,
          hasUnsavedChanges: hasNewerChanges,
          lastSaveError: null,
          documentFieldErrors: draftFieldErrors,
          lastSavedAt: Date.now(),
          syncStatus: 'synced',
        })
        useGraphViewStore.getState().notifyDocumentSaved({ documentId, revision: docRes.revision })
        quietValidation.schedule(async () => {
          // La saisie a repris (le prochain enregistrement replanifie), ou le graphe a été
          // vidé ou remplacé : ne rien lancer.
          const current = get()
          const currentId = current.documentId ?? current.dialogueMetadata.filename ?? null
          if (
            current.activeLoadSeq !== saveLoadSeq ||
            currentId !== documentId ||
            current.hasUnsavedChanges
          ) {
            return
          }
          try {
            await current.validateGraph()
          } catch (validationError) {
            console.error('Validation après sauvegarde:', validationError)
          }
        })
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
