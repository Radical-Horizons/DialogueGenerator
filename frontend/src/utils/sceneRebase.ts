/**
 * Entre la fusion (`sceneMerge`, fonctions pures sur une scène) et ce que tiennent le store, le
 * serveur et la pile d'annulation.
 */
import type { Edge, Node } from 'reactflow'
import type { GraphSnapshot, GraphState, SentSave, StoredScene, VersionMark } from '../store/types/graphState'
import { applyBindingsToDocument, parseBindingsFromDocument } from './dialogueFlagBindings'
import { documentToGraph, graphToDocument } from './documentToGraph'
import { buildSavePayload, type SavePayload } from './graphSavePayload'
import { readIntentionalCycleIdsFromLayout } from './layoutIntentionalCycles'
import { sameJson } from './sameJson'
import {
  hasRemoteText,
  mergeScene,
  remoteChanges,
  type MergeableScene,
  type MergeReport,
  type RemoteChanges,
} from './sceneMerge'
import { projectStoredDialogue } from './storedDialogueProjection'
import { toPersistedLayout, toTextCardsWorkingLayout } from './syncDocLayout'

type Fields = Record<string, unknown>

/** Base inconnue : rien ne passe pour supprimé, la fusion garde tout des deux côtés. */
const NO_SCENE: MergeableScene = { nodes: [], flags: [], scene: null, layout: {} }

export function mergeablePayload(payload: SavePayload): MergeableScene {
  return {
    title: payload.document.title as string | undefined,
    nodes: payload.document.nodes as Fields[],
    flags: payload.flagBindings,
    scene: payload.scene,
    layout: toPersistedLayout(payload.layout),
  }
}

/** Même conversion que la nôtre : ce que le chargement normalise n'est pas une modification. */
export function mergeableStored(stored: StoredScene | null): MergeableScene {
  if (!stored) return NO_SCENE
  const { nodes, edges } = documentToGraph(stored.document, null)
  return {
    title: stored.document.title as string | undefined,
    nodes: graphToDocument(nodes, edges).nodes,
    flags: parseBindingsFromDocument(stored.document),
    scene: stored.scene,
    layout: stored.layout,
  }
}

function documentOf({ title, nodes, flags }: MergeableScene): Fields {
  const document: Fields = { ...graphToDocument([], []), nodes }
  if (title?.trim()) document.title = title
  applyBindingsToDocument(document, flags)
  return document
}

export function payloadOf(merged: MergeableScene): SavePayload {
  return {
    document: documentOf(merged),
    scene: merged.scene,
    layout: toTextCardsWorkingLayout(merged.layout),
    flagBindings: merged.flags,
  }
}

/** Ce que l'autre version a changé depuis le dernier état acquitté, ou depuis notre envoi resté sans réponse. */
export function changesFromServer(
  server: StoredScene,
  serverSaveId: string | null | undefined,
  acknowledged: StoredScene | null,
  unanswered: readonly SentSave[],
): RemoteChanges {
  const own = unanswered.find(({ saveId }) => saveId === serverSaveId)
  const base = own
    ? { document: own.document, scene: own.scene, layout: acknowledged?.layout ?? {} }
    : acknowledged
  return remoteChanges(mergeableStored(base), mergeableStored(server))
}

export function changesFromLayout(before: Fields, after: Fields): RemoteChanges {
  return remoteChanges({ ...NO_SCENE, layout: before }, { ...NO_SCENE, layout: after })
}

const union = <T>(a: readonly T[], b: readonly T[]): T[] => [...new Set([...a, ...b])]

/** Marque du prochain enregistrement : l'état qu'il remplace se garde, et l'auteur sait ce qui a été réuni. */
export function markAfterMerge(
  mark: VersionMark | undefined,
  remote: RemoteChanges,
  report: MergeReport,
): VersionMark | undefined {
  if (!hasRemoteText(remote)) return mark
  const earlier = mark?.merge
  const merge: MergeReport = {
    collided: union(earlier?.collided ?? [], report.collided),
    collidedHeader: union(earlier?.collidedHeader ?? [], report.collidedHeader),
    restored: union(earlier?.restored ?? [], report.restored),
  }
  const lostNothing = merge.collided.length === 0 && merge.collidedHeader.length === 0
  // Le premier état que cet enregistrement remplace est celui de la sauvegarde : Versions le nomme ainsi.
  const keepsOrigin = lostNothing || mark?.origin === 'recovery'
  return { ...mark, origin: keepsOrigin ? (mark?.origin ?? 'merge') : 'conflict', merge }
}

/**
 * Une carte que la fusion n'a pas touchée garde son objet : sa mesure, sa sélection et le champ où
 * l'auteur écrit en dépendent.
 */
function keepNodes(projected: Node[], current: readonly Node[]): Node[] {
  const known = new Map(current.map((node) => [node.id, node]))
  return projected.map((node) => {
    const previous = known.get(node.id)
    if (!previous) return node
    const data = sameJson(previous.data, node.data) ? previous.data : node.data
    return data === previous.data && node.type === previous.type && sameJson(previous.position, node.position)
      ? previous
      : { ...previous, type: node.type, position: node.position, data }
  })
}

function keepEdges(projected: Edge[], current: readonly Edge[]): Edge[] {
  const known = new Map(current.map((edge) => [edge.id, edge]))
  const shape = ({ source, target, sourceHandle, label, data }: Edge) => ({ source, target, sourceHandle, label, data })
  return projected.map((edge) => {
    const previous = known.get(edge.id)
    return previous && sameJson(shape(previous), shape(edge)) ? previous : edge
  })
}

type OpenGraph = Pick<GraphState, 'nodes' | 'edges'> & {
  document: Record<string, unknown>
  layout: Record<string, unknown>
}

function graphOf(
  merged: MergeableScene,
  current: Pick<GraphState, 'nodes' | 'edges'>,
  spacingMode: GraphState['layoutSpacingMode'],
): OpenGraph {
  const document = documentOf(merged)
  const projected = projectStoredDialogue(document, merged.layout, spacingMode)
  return {
    nodes: keepNodes(projected.nodes, current.nodes),
    edges: keepEdges(projected.edges, current.edges),
    document,
    layout: projected.layout,
  }
}

/** La scène ouverte, saisie en cours comprise, avec ce que l'autre version a changé. */
export function rebaseOpenScene(
  state: GraphState,
  remote: RemoteChanges,
): { graph: OpenGraph; merged: MergeableScene; report: MergeReport } {
  const { scene: merged, report } = mergeScene(mergeablePayload(buildSavePayload(state)), remote)
  return { graph: graphOf(merged, state, state.layoutSpacingMode), merged, report }
}

/**
 * Étape d'annulation prise avant une fusion : ce que l'autre version a écrit depuis y est rejoué.
 * Annuler reprend les gestes de l'auteur, jamais ceux de l'autre.
 */
export function rebaseSnapshot(snapshot: GraphSnapshot, state: GraphState): GraphSnapshot {
  const missed = state.remoteChanges.slice(snapshot.remoteSeen)
  if (missed.length === 0) return snapshot
  const { header, scene, dialogueFlagBindings } = snapshot
  const payload = buildSavePayload({
    ...state,
    nodes: snapshot.nodes,
    edges: snapshot.edges,
    document: snapshot.document,
    layout: snapshot.layout,
    scene: header?.scene ?? scene ?? null,
    dialogueFlagBindings: dialogueFlagBindings ?? [],
    intentionalCycles: header?.intentionalCycles ?? state.intentionalCycles,
  })
  const merged = missed.reduce((ours, remote) => mergeScene(ours, remote).scene, mergeablePayload(payload))
  return {
    ...snapshot,
    ...graphOf(merged, snapshot, state.layoutSpacingMode),
    remoteSeen: state.remoteChanges.length,
    ...(header
      ? {
          header: {
            title: merged.title,
            scene: merged.scene,
            intentionalCycles: readIntentionalCycleIdsFromLayout(merged.layout),
          },
        }
      : {}),
    ...(scene !== undefined ? { scene: merged.scene } : {}),
    ...(dialogueFlagBindings ? { dialogueFlagBindings: merged.flags } : {}),
  }
}
