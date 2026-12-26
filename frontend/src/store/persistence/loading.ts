/** Ouvrir une scène : la lire au serveur, la poser dans le store, puis proposer ce que le journal local a gardé. */
import * as documentsAPI from '../../api/documents'
import { parseBindingsFromDocument } from '../../utils/dialogueFlagBindings'
import { readIntentionalCycleIdsFromLayout } from '../../utils/layoutIntentionalCycles'
import {
  hasLayoutPositions,
  projectStoredDialogue,
  splitScene,
  storedLayoutAsPersisted,
} from '../../utils/storedDialogueProjection'
import { UNITY_SCHEMA_VERSION } from '../../utils/unitySchemaVersion'
import { useAuthStore } from '../authStore'
import { freshSceneSession, type GraphState, type GraphStore } from '../types/graphState'
import { readStoredLayout } from '../utils/serverVersion'
import { proposeJournalRecovery } from './journalRecovery'
import { persistFirstLayout, watchLayoutPuts } from './layoutPut'

/** Le document et la disposition du serveur, tels que le store les tient une fois ouverts. */
function readScene(
  documentId: string,
  source: Record<string, unknown>,
  serverLayout: Record<string, unknown>,
  spacingMode: GraphState['layoutSpacingMode'],
) {
  const { document, scene } = splitScene(source)
  const { nodes, edges, layout, layoutPositions } = projectStoredDialogue(document, serverLayout, spacingMode)
  return {
    hasPositions: hasLayoutPositions(layoutPositions),
    loaded: {
      documentId,
      nodes,
      edges,
      document,
      layout,
      scene,
      metadata: {
        title: 'Dialogue Unity',
        node_count: nodes.filter((n) => n.type !== 'testNode').length,
        edge_count: edges.length,
        filename: documentId,
      },
      acknowledgedScene: { document, scene, layout: storedLayoutAsPersisted(serverLayout) },
    },
  }
}

function parseRawDialogue(jsonContent: string): Record<string, unknown> {
  let parsed: unknown
  try {
    parsed = JSON.parse(jsonContent)
  } catch {
    throw new Error('Contenu JSON invalide')
  }
  return Array.isArray(parsed)
    ? { schemaVersion: UNITY_SCHEMA_VERSION, nodes: parsed }
    : (parsed as Record<string, unknown>)
}

export function createLoading(
  store: GraphStore,
): Pick<
  GraphState,
  'loadDialogueFromRawJson' | 'loadDialogueByDocumentId' | 'incrementLoadSeq' | 'applyLoadResult'
> {
  const { getState, setState } = store
  return {
    /** Charge depuis le JSON brut (frontend uniquement). Repli quand la route des documents rend 404. */
    loadDialogueFromRawJson: async (jsonContent, documentId) => {
      const loadSeq = getState().activeLoadSeq
      setState({ isLoading: true })
      try {
        const source = parseRawDialogue(jsonContent)
        let serverLayout: Record<string, unknown> = {}
        try {
          serverLayout = (await documentsAPI.getLayout(documentId)).layout ?? {}
        } catch {
          // Disposition illisible : les cartes se disposent, le dialogue s'ouvre quand même.
        }
        const { loaded } = readScene(documentId, source, serverLayout, getState().layoutSpacingMode)
        getState().applyLoadResult({ ...loaded, documentRevision: 1, layoutRevision: 1, loadSeq })
        getState().normalizeEdgeColors({ skipMarkDirty: true })
      } catch (error) {
        if (getState().activeLoadSeq !== loadSeq) return
        setState({ isLoading: false })
        throw error
      }
    },

    loadDialogueByDocumentId: async (documentId) => {
      const loadSeq = getState().activeLoadSeq
      const noLayoutPutSince = watchLayoutPuts()
      setState({ isLoading: true })
      try {
        const [served, storedLayout] = await Promise.all([
          documentsAPI.getDocument(documentId),
          readStoredLayout(documentId),
        ])
        const { loaded, hasPositions } = readScene(
          documentId,
          served.document,
          storedLayout.layout,
          getState().layoutSpacingMode,
        )
        const applied = getState().applyLoadResult({
          ...loaded,
          documentRevision: served.revision,
          layoutRevision: storedLayout.revision,
          acknowledgedLayout: noLayoutPutSince() && hasPositions ? loaded.acknowledgedScene.layout : null,
          loadSeq,
          documentPersisted: true,
          canEditDocument: served.capabilities?.can_edit ?? true,
          canDeleteDocument: served.capabilities?.can_delete ?? false,
          isDocumentOwner: served.capabilities?.is_owner ?? false,
        })
        getState().normalizeEdgeColors({ skipMarkDirty: true })
        if (!applied) return
        void proposeJournalRecovery(store, documentId, served).catch((error: unknown) =>
          console.warn('Journal local illisible :', error),
        )
        if (!hasPositions) persistFirstLayout(store, documentId, loadSeq)
      } catch (error: unknown) {
        if (getState().activeLoadSeq !== loadSeq) return
        console.error('Erreur chargement document:', error)
        setState({ isLoading: false })
        throw error
      }
    },

    incrementLoadSeq: () => {
      let nextSeq = 0
      setState((state) => {
        nextSeq = state.activeLoadSeq + 1
        return {
          activeLoadSeq: nextSeq,
          activeSaveSeq: state.activeSaveSeq + 1,
          isSaving: false,
        }
      })
      return nextSeq
    },

    applyLoadResult: ({ loadSeq, metadata, ...loaded }) => {
      const currentSeq = getState().activeLoadSeq
      if (loadSeq !== currentSeq) {
        console.warn(
          `[Persistence] Ignored stale load result (seq ${loadSeq}, current ${currentSeq})`,
        )
        return false
      }

      const intentionalCycles = readIntentionalCycleIdsFromLayout(loaded.layout)
      try {
        localStorage.setItem('graph_intentional_cycles', JSON.stringify(intentionalCycles))
      } catch (e) {
        console.warn('[Persistence] localStorage intentional cycles:', e)
      }

      setState({
        ...freshSceneSession,
        ...loaded,
        dialogueMetadata: metadata,
        acknowledgedLayout: loaded.acknowledgedLayout ?? null,
        acknowledgedScene: loaded.acknowledgedScene ?? null,
        loadedByUserId: useAuthStore.getState().user?.id ?? null,
        documentPersisted: loaded.documentPersisted ?? false,
        scene: loaded.scene ?? null,
        canEditDocument: loaded.canEditDocument ?? true,
        canDeleteDocument: loaded.canDeleteDocument ?? false,
        isDocumentOwner: loaded.isDocumentOwner ?? false,
        dialogueFlagBindings: parseBindingsFromDocument(loaded.document),
        activeSaveSeq: getState().activeSaveSeq + 1,
        intentionalCycles,
      })
      return true
    },
  }
}
