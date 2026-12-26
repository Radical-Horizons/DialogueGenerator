/**
 * La scène d'ici face à celle du serveur : lire ses positions, remplacer la scène ouverte d'un bloc,
 * répondre à un enregistrement refusé (409).
 */
import type { StoreApi } from 'zustand'
import * as documentsAPI from '../../api/documents'
import type { DocumentConflict } from '../../utils/documentSaveErrors'
import { buildSavePayload, type SavePayload } from '../../utils/graphSavePayload'
import { readIntentionalCycleIdsFromLayout } from '../../utils/layoutIntentionalCycles'
import { mergeScene, type RemoteChanges } from '../../utils/sceneMerge'
import {
  changesFromServer,
  markAfterMerge,
  mergeablePayload,
  payloadOf,
  rebaseOpenScene,
} from '../../utils/sceneRebase'
import { splitScene, storedLayoutAsPersisted } from '../../utils/storedDialogueProjection'
import { followReplacedTexts } from '../slices/undoSlice'
import type { GraphState, StoredScene, VersionMark } from '../types/graphState'

type GraphStore = Pick<StoreApi<GraphState>, 'getState' | 'setState'>

/** Disposition du serveur ; une scène qui n'en a pas encore n'est pas une erreur. */
export async function readStoredLayout(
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

/** Graphe remplacé d'un bloc (reprise, restauration, fusion), avec `rest`, et ce qui en dépend. */
export function replaceOpenScene(
  { getState, setState }: GraphStore,
  graph: Pick<GraphState, 'nodes' | 'edges'> & {
    document: Record<string, unknown>
    layout: Record<string, unknown>
  },
  rest: Partial<GraphState>,
): void {
  const state = getState()
  const present = new Set(graph.nodes.map((node) => node.id))
  setState({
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
    ...rest,
  })
  followReplacedTexts(state.nodes)
}

/**
 * La scène ouverte reçoit ce que l'autre version a changé, sous la saisie en cours. Pas d'étape
 * d'annulation : ce n'est pas un geste de l'auteur, et les étapes d'avant le rejouent
 * (`rebaseSnapshot`).
 */
export function mergeIntoOpenScene(store: GraphStore, documentId: string, remote: RemoteChanges): void {
  const state = store.getState()
  const { graph, merged, report } = rebaseOpenScene(state, remote)
  const mark = markAfterMerge(state.pendingVersionOrigins[documentId], remote, report)
  replaceOpenScene(store, graph, {
    scene: merged.scene,
    dialogueFlagBindings: merged.flags,
    remoteChanges: [...state.remoteChanges, remote],
    ...(mark ? { pendingVersionOrigins: { ...state.pendingVersionOrigins, [documentId]: mark } } : {}),
  })
  store.getState().normalizeEdgeColors({ skipMarkDirty: true })
}

/** Un enregistrement et la révision d'où il part. */
export interface PendingSave {
  snap: GraphState
  payload: SavePayload
  versionMark: VersionMark | undefined
  documentRevision: number
  layoutRevision: number
}

/** Toute la scène repart, fiche, titre et flags compris : ceux du serveur sont ceux de la sauvegarde. */
const WHOLE_SCENE = { sceneDirty: true, titleDirty: true, flagsDirty: true } as const

/**
 * 409 : ce qui repart à la place de `save`, depuis la version du serveur. La saisie s'y réunit ; si
 * le serveur a rendu la scène d'une sauvegarde après la révision d'où `save` partait, une fusion
 * prendrait ce retour en arrière pour des suppressions : la scène d'ici reste donc entière, et l'état
 * récupéré va dans Versions. `openScene` : la scène ouverte, `null` si elle a été quittée.
 */
export function answerConflict(
  store: GraphStore,
  documentId: string,
  conflict: DocumentConflict,
  stored: { layout: Record<string, unknown>; revision: number; isSettled: boolean },
  save: PendingSave,
  isSceneOpen: boolean,
): PendingSave {
  const { document, scene } = splitScene(conflict.document)
  const server: StoredScene = { document, scene, layout: storedLayoutAsPersisted(stored.layout) }
  const isRecovered = (conflict.recoveredRevision ?? 0) > save.documentRevision
  const base = isSceneOpen ? store.getState() : save.snap
  const revisions = { documentRevision: conflict.revision, layoutRevision: stored.revision }
  const acknowledged = {
    acknowledgedScene: server,
    acknowledgedLayout: stored.isSettled && !isRecovered ? server.layout : null,
    unansweredSaves: [],
  }
  const remote = changesFromServer(server, conflict.saveId, base.acknowledgedScene, base.unansweredSaves)

  if (!isSceneOpen) {
    // Scène quittée pendant l'envoi : le graphe en montre une autre, la réponse s'en passe.
    const snap = { ...save.snap, ...acknowledged }
    if (isRecovered) {
      const versionMark: VersionMark = { ...save.versionMark, origin: 'recovery' }
      return { ...revisions, snap: { ...snap, ...WHOLE_SCENE }, payload: save.payload, versionMark }
    }
    const { scene: merged, report } = mergeScene(mergeablePayload(save.payload), remote)
    return {
      ...revisions,
      snap,
      payload: payloadOf(merged),
      versionMark: markAfterMerge(save.versionMark, remote, report),
    }
  }

  if (isRecovered) {
    const { pendingVersionOrigins } = base
    store.setState({
      ...WHOLE_SCENE,
      pendingVersionOrigins: {
        ...pendingVersionOrigins,
        [documentId]: { ...pendingVersionOrigins[documentId], origin: 'recovery' },
      },
    })
  } else {
    mergeIntoOpenScene(store, documentId, remote)
  }
  store.setState({ ...revisions, ...acknowledged })
  const snap = store.getState()
  return {
    ...revisions,
    snap,
    payload: buildSavePayload(snap),
    versionMark: snap.pendingVersionOrigins[documentId],
  }
}
