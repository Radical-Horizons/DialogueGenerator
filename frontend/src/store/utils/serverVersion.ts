/**
 * La scène d'ici face à celle du serveur : lire ses positions, remplacer la scène ouverte d'un bloc,
 * répondre à un enregistrement refusé (409).
 */
import type { StoreApi } from 'zustand'
import * as documentsAPI from '../../api/documents'
import type { DocumentGetResponse } from '../../types/documents'
import type { DocumentConflict, LayoutConflict } from '../../utils/documentSaveErrors'
import { buildSavePayload, type SavePayload } from '../../utils/graphSavePayload'
import { readIntentionalCycleIdsFromLayout } from '../../utils/layoutIntentionalCycles'
import { mergeScene, type RemoteChanges } from '../../utils/sceneMerge'
import {
  changesFromLayout,
  changesFromServer,
  markAfterMerge,
  mergeablePayload,
  payloadOf,
  rebaseOpenScene,
} from '../../utils/sceneRebase'
import { splitScene, storedLayoutAsPersisted } from '../../utils/storedDialogueProjection'
import { followReplacedTexts } from '../slices/undoSlice'
import type { GraphState, RecoveredOver, StoredScene, VersionMark } from '../types/graphState'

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
function mergeIntoOpenScene(store: GraphStore, documentId: string, remote: RemoteChanges): void {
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

/**
 * La scène partie de `revision` est-elle plus avancée que celle qu'une sauvegarde a rendue au serveur
 * depuis ? Une fusion prendrait alors ce retour en arrière pour des suppressions. Partie d'une révision
 * dont la scène du serveur descend, elle s'y réunit comme les autres ; `null` alors.
 */
export function aheadOfRecovery(
  server: Pick<DocumentGetResponse, 'revision' | 'recoveredRevision' | 'recoveredFromRevision'>,
  revision: number,
): RecoveredOver | null {
  const { recoveredRevision, recoveredFromRevision } = server
  if (!recoveredRevision || revision >= recoveredRevision || revision <= (recoveredFromRevision ?? 0)) return null
  return { from: revision, isWorkedOn: server.revision > recoveredRevision }
}

/** Toute la scène repart, fiche, titre et flags compris : ceux du serveur sont ceux de la sauvegarde. */
const WHOLE_SCENE = { sceneDirty: true, titleDirty: true, flagsDirty: true } as const

/**
 * 409 : ce qui repart à la place de `save`, depuis la version du serveur. La saisie s'y réunit ; face à
 * une sauvegarde moins avancée (`aheadOfRecovery`), la scène d'ici reste entière et celle du serveur va
 * dans Versions. `isSceneOpen` : faux si la scène a été quittée pendant l'envoi.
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
  const recovery = aheadOfRecovery(conflict, save.documentRevision)
  const base = isSceneOpen ? store.getState() : save.snap
  const revisions = { documentRevision: conflict.revision, layoutRevision: stored.revision }
  const acknowledged = {
    acknowledgedScene: server,
    acknowledgedLayout: stored.isSettled && !recovery ? server.layout : null,
    unansweredSaves: [],
  }
  const remote = changesFromServer(server, conflict.saveId, base.acknowledgedScene, base.unansweredSaves)

  if (!isSceneOpen) {
    // Scène quittée pendant l'envoi : le graphe en montre une autre, la réponse s'en passe.
    const snap = { ...save.snap, ...acknowledged }
    if (recovery) {
      const versionMark: VersionMark = { ...save.versionMark, origin: 'recovery', recovery }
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

  if (recovery) {
    const { pendingVersionOrigins } = base
    store.setState({
      ...WHOLE_SCENE,
      pendingVersionOrigins: {
        ...pendingVersionOrigins,
        [documentId]: { ...pendingVersionOrigins[documentId], origin: 'recovery', recovery },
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

/** 409 sur la seule disposition : positions réunies carte par carte ; rend ce qui repart. */
export function answerLayoutConflict(
  store: GraphStore,
  documentId: string,
  conflict: LayoutConflict,
  { snap, payload }: Pick<PendingSave, 'snap' | 'payload'>,
  isSceneOpen: boolean,
): SavePayload {
  const layout = storedLayoutAsPersisted(conflict.layout)
  const { acknowledgedScene } = isSceneOpen ? store.getState() : snap
  const remote = changesFromLayout(acknowledgedScene?.layout ?? {}, layout)
  if (isSceneOpen) {
    mergeIntoOpenScene(store, documentId, remote)
    store.setState({
      layoutRevision: conflict.revision,
      ...(acknowledgedScene ? { acknowledgedScene: { ...acknowledgedScene, layout } } : {}),
    })
  }
  return { ...payload, layout: payloadOf(mergeScene(mergeablePayload(payload), remote).scene).layout }
}
