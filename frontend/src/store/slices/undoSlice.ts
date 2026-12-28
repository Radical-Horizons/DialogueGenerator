/**
 * Slice undo/redo du store graphe (Story 2.14 FR35).
 * undoStack / redoStack (snapshots nodes+edges), limite 50.
 */
import type { StateCreator } from 'zustand'
import type { Node, Edge } from 'reactflow'
import type {
  GraphState,
  GraphSnapshot,
  GraphSnapshotHeader,
  HiddenChoicesChange,
  StepReplyOptions,
} from '../types/graphState'
import { openDialogueId } from '../utils/dialogueOrigin'
import { isSceneReadOnly } from '../utils/sceneAccess'
import { cloneJson } from '../../utils/cloneJson'
import { describeHistoryChange } from '../../utils/historyAnnouncement'
import { rebaseSnapshot } from '../../utils/sceneRebase'
import type { SceneSheet } from '../../utils/sceneSheet'
import { effectiveSceneSheet } from './sceneSlice'

const MAX_UNDO_SNAPSHOTS = 50

/** Profondeur de `runAsSingleUndoStep` : tant qu'elle est non nulle, le snapshot est déjà pris. */
let undoStepDepth = 0

/** Actions uniquement — `undoStack` / `redoStack` viennent de `initialState`. */
export type UndoSlice = Pick<
  GraphState,
  | 'undo'
  | 'redo'
  | 'canUndo'
  | 'canRedo'
  | '_pushUndoSnapshot'
  | 'clearUndoHistory'
  | 'runAsSingleUndoStep'
  | 'runWithoutUndoStep'
>

interface ReplyOptionsHistory {
  /** Option affichée de chaque réplique, à garder dans l'étape. */
  shown: () => StepReplyOptions['shown']
  /** Après CTRL+Z ou CTRL+Y, le graphe déjà rendu : les options suivent. */
  restore: (step: StepReplyOptions) => void
  /** Scène remplacée d'un bloc, `before` ses répliques d'avant : les options suivent le texte arrivé. */
  followReplaced: (before: readonly Node[]) => void
}
let replyOptions: ReplyOptionsHistory = { shown: () => new Map(), restore: () => {}, followReplaced: () => {} }

/** Posé par `writeSlotStore`, qui importe ce store : pas d'import circulaire. */
export function registerReplyOptionsHistory(history: ReplyOptionsHistory): void {
  replyOptions = history
}

/** À appeler après chaque remplacement de la scène ouverte qui n'est ni CTRL+Z ni CTRL+Y. */
export const followReplacedTexts = (before: readonly Node[]): void => replyOptions.followReplaced(before)

function cloneSnapshot(
  state: {
    nodes: Node[]
    edges: Edge[]
    document: Record<string, unknown> | null
    layout: Record<string, unknown> | null
    remoteChanges: GraphState['remoteChanges']
    sheetArrivals: GraphState['sheetArrivals']
  },
  rewritten: readonly HiddenChoicesChange[] = [],
): GraphSnapshot {
  return {
    replyOptions: { shown: replyOptions.shown(), rewritten },
    remoteSeen: state.remoteChanges.length,
    arrivalsSeen: state.sheetArrivals.length,
    nodes: state.nodes.map((n) => ({ ...n, data: cloneJson(n.data) })),
    edges: state.edges.map((e) => ({ ...e })),
    document: state.document ? cloneJson(state.document) : null,
    layout: state.layout ? cloneJson(state.layout) : null,
  }
}

/** Le titre n'est pas un geste du graphe : annuler ne doit pas revenir sur un renommage. */
function restoreDocument(
  { document: snapshot, header }: GraphSnapshot,
  current: Record<string, unknown> | null,
): Record<string, unknown> | null {
  if (!snapshot) return null
  const restored = JSON.parse(JSON.stringify(snapshot)) as Record<string, unknown>
  if (current) {
    const title = header ? header.title : current.title
    if (title === undefined) delete restored.title
    else restored.title = title
  }
  return restored
}

/** Étape opposée à celle qui se rend : l'état du moment, et les options masquées à changer dans l'autre sens. */
function oppositeOf(restored: GraphSnapshot, state: GraphState): GraphSnapshot {
  const rewritten = restored.replyOptions.rewritten.map((change) => ({
    ...change,
    before: change.after,
    after: change.before,
  }))
  const opposite = withFlagBindings(cloneSnapshot(state, rewritten), restored, state)
  return withHeader(withScene(opposite, restored, state), restored, state)
}

/** L'étape opposée garde les déclarations du moment, si l'étape restaurée en porte. */
function withFlagBindings(
  opposite: GraphSnapshot,
  restored: GraphSnapshot,
  state: Pick<GraphState, 'dialogueFlagBindings'>,
): GraphSnapshot {
  if (restored.dialogueFlagBindings === undefined) return opposite
  return { ...opposite, dialogueFlagBindings: state.dialogueFlagBindings.map((b) => ({ ...b })) }
}

/** Titre, fiche et cycles voulus du moment, pour une étape qui les remplace (restauration, 10.5). */
function headerOf(
  state: Pick<GraphState, 'document' | 'scene' | 'intentionalCycles'>,
): GraphSnapshotHeader {
  return {
    title: state.document?.title,
    scene: sceneOf(state),
    intentionalCycles: [...state.intentionalCycles],
  }
}

function withHeader(opposite: GraphSnapshot, restored: GraphSnapshot, state: GraphState): GraphSnapshot {
  return restored.header === undefined ? opposite : { ...opposite, header: headerOf(state) }
}

/** Marqués modifiés : sinon, sur conflit, ceux du serveur reviendraient. */
function restoredHeader(snapshot: GraphSnapshot): Partial<GraphState> {
  if (snapshot.header === undefined) return {}
  return {
    scene: snapshot.header.scene ? cloneJson(snapshot.header.scene) : null,
    sceneDirty: true,
    titleDirty: true,
    intentionalCycles: [...snapshot.header.intentionalCycles],
  }
}

function sceneOf(state: Pick<GraphState, 'scene'>): SceneSheet | null {
  return state.scene ? cloneJson(state.scene) : null
}

/** L'étape opposée garde la fiche du moment, si l'étape restaurée en porte une. */
function withScene(opposite: GraphSnapshot, restored: GraphSnapshot, state: GraphState): GraphSnapshot {
  return restored.scene === undefined ? opposite : { ...opposite, scene: sceneOf(state) }
}

function restoredScene(snapshot: GraphSnapshot): Partial<GraphState> {
  if (snapshot.scene === undefined) return {}
  return { scene: snapshot.scene ? cloneJson(snapshot.scene) : null, sceneDirty: true }
}

/** La fiche de l'étape, avec ce qu'elle a reçu depuis (résultat d'une recherche). */
function withSheetArrivals(snapshot: GraphSnapshot, state: GraphState): GraphSnapshot {
  const missed = state.sheetArrivals.slice(snapshot.arrivalsSeen)
  if (missed.length === 0) return snapshot
  const replay = (scene: SceneSheet | null) =>
    missed.reduce((sheet, arrival) => arrival(sheet), effectiveSceneSheet({ scene, nodes: snapshot.nodes }))
  return {
    ...snapshot,
    ...(snapshot.scene === undefined ? {} : { scene: replay(snapshot.scene) }),
    ...(snapshot.header ? { header: { ...snapshot.header, scene: replay(snapshot.header.scene) } } : {}),
  }
}

/**
 * L'étape telle qu'elle revient : annuler ne reprend que les gestes de l'auteur. Une fusion se rejoue
 * sur la fiche complétée : elle a pu y remplacer le résultat reçu.
 */
function snapshotToRestore(taken: GraphSnapshot, state: GraphState): GraphSnapshot {
  return rebaseSnapshot(withSheetArrivals(taken, state), state)
}

function restoredFlagBindings(snapshot: GraphSnapshot): Partial<GraphState> {
  if (snapshot.dialogueFlagBindings === undefined) return {}
  return {
    dialogueFlagBindings: snapshot.dialogueFlagBindings.map((b) => ({ ...b })),
  }
}

/** Restauration annulée avant d'être partie : l'état du serveur n'est pas remplacé. */
function withoutPendingRestore(state: GraphState): GraphState['pendingVersionOrigins'] {
  const id = openDialogueId(state)
  if (!id || state.pendingVersionOrigins[id]?.origin !== 'restore') return state.pendingVersionOrigins
  const rest = { ...state.pendingVersionOrigins }
  delete rest[id]
  return rest
}

export const createUndoSlice: StateCreator<GraphState, [], [], UndoSlice> = (set, get) => ({
  undo: () => {
    const state = get()
    if (state.undoStack.length === 0 || isSceneReadOnly(state)) return
    const snapshot = snapshotToRestore(state.undoStack[state.undoStack.length - 1], state)
    const redoSnapshot = oppositeOf(snapshot, state)
    const restoredNodes = snapshot.nodes.map((n) => ({
      ...n,
      data: JSON.parse(JSON.stringify(n.data)),
    }))
    const restoredEdges = [...snapshot.edges]
    const updates: Record<string, unknown> = {
      nodes: restoredNodes,
      edges: restoredEdges,
      undoStack: state.undoStack.slice(0, -1),
      redoStack: [...state.redoStack, redoSnapshot],
      document: restoreDocument(snapshot, state.document),
      layout: snapshot.layout
        ? (JSON.parse(JSON.stringify(snapshot.layout)) as Record<string, unknown>)
        : null,
      historyAnnouncement: {
        message: describeHistoryChange('undo', state.nodes, restoredNodes, snapshot.scene !== undefined),
        seq: (state.historyAnnouncement?.seq ?? 0) + 1,
      },
      ...restoredFlagBindings(snapshot),
      ...restoredScene(snapshot),
      ...restoredHeader(snapshot),
      ...(snapshot.header ? { pendingVersionOrigins: withoutPendingRestore(state) } : {}),
    }
    set(updates)
    replyOptions.restore(snapshot.replyOptions)
    get().markDirty()
  },

  redo: () => {
    const state = get()
    if (state.redoStack.length === 0 || isSceneReadOnly(state)) return
    const snapshot = snapshotToRestore(state.redoStack[state.redoStack.length - 1], state)
    const undoSnapshot = oppositeOf(snapshot, state)
    const restoredNodes = snapshot.nodes.map((n) => ({
      ...n,
      data: JSON.parse(JSON.stringify(n.data)),
    }))
    const redoUpdates: Record<string, unknown> = {
      nodes: restoredNodes,
      edges: [...snapshot.edges],
      undoStack: [...state.undoStack, undoSnapshot],
      redoStack: state.redoStack.slice(0, -1),
      document: restoreDocument(snapshot, state.document),
      layout: snapshot.layout
        ? (JSON.parse(JSON.stringify(snapshot.layout)) as Record<string, unknown>)
        : null,
      historyAnnouncement: {
        message: describeHistoryChange('redo', state.nodes, restoredNodes, snapshot.scene !== undefined),
        seq: (state.historyAnnouncement?.seq ?? 0) + 1,
      },
      ...restoredFlagBindings(snapshot),
      ...restoredScene(snapshot),
      ...restoredHeader(snapshot),
    }
    set(redoUpdates)
    replyOptions.restore(snapshot.replyOptions)
    if (snapshot.header) get().markVersionOrigin('restore')
    get().markDirty()
  },

  canUndo: () => get().undoStack.length > 0,
  canRedo: () => get().redoStack.length > 0,

  _pushUndoSnapshot: (options) => {
    if (undoStepDepth > 0) return
    const state = get()
    const cloned = cloneSnapshot(state, options?.rewrittenOptions)
    const snapshot: GraphSnapshot = options?.withHeader
      ? {
          ...cloned,
          dialogueFlagBindings: state.dialogueFlagBindings.map((b) => ({ ...b })),
          header: headerOf(state),
        }
      : options?.withScene
        ? { ...cloned, scene: sceneOf(state) }
        : cloned
    let nextUndo = [...state.undoStack, snapshot]
    if (nextUndo.length > MAX_UNDO_SNAPSHOTS) nextUndo = nextUndo.slice(-MAX_UNDO_SNAPSHOTS)
    set({ undoStack: nextUndo, redoStack: [] })
  },

  clearUndoHistory: () => set({ undoStack: [], redoStack: [], historyAnnouncement: null }),

  runWithoutUndoStep: (action) => {
    // Même garde que `runAsSingleUndoStep`, sans snapshot : `_pushUndoSnapshot` ne fait rien.
    undoStepDepth += 1
    try {
      action()
    } finally {
      undoStepDepth -= 1
    }
  },

  runAsSingleUndoStep: (action, rewrittenOptions) => {
    const before = get()
    get()._pushUndoSnapshot({ rewrittenOptions })
    const pushed = get()
    undoStepDepth += 1
    try {
      action()
    } finally {
      undoStepDepth -= 1
    }
    // Une action qui ne touche pas le graphe n'est pas une étape : on rend la pile undo et le redo.
    const after = get()
    const stepPushed = pushed.undoStack !== before.undoStack && after.undoStack === pushed.undoStack
    const flagsChanged = after.dialogueFlagBindings !== before.dialogueFlagBindings
    if (
      stepPushed &&
      !flagsChanged &&
      after.nodes === before.nodes &&
      after.edges === before.edges &&
      after.document === before.document &&
      after.layout === before.layout
    ) {
      set({ undoStack: before.undoStack, redoStack: before.redoStack })
    } else if (stepPushed && flagsChanged) {
      const stack = after.undoStack
      const top = stack[stack.length - 1]
      set({
        undoStack: [
          ...stack.slice(0, -1),
          { ...top, dialogueFlagBindings: before.dialogueFlagBindings.map((b) => ({ ...b })) },
        ],
      })
    }
  },
})
