/**
 * Fiche de scène du dialogue ouvert. Tenue hors de `document` : les exports qui en
 * partent sont propres par construction, et un PUT ne la porte que si elle a changé.
 */
import type { StateCreator } from 'zustand'
import type { GraphState } from '../types/graphState'
import { useAuthStore } from '../authStore'
import { mentionNames, useSceneCatalogStore } from '../sceneCatalogStore'
import {
  buildSceneGeneration,
  effectiveSheetOf,
  type SceneGeneration,
  type SceneSheet,
} from '../../utils/sceneSheet'
import { cleanFicheChoices } from '../../utils/sceneFicheChoices'
import { findPlaythroughStartNode } from '../../utils/scenarioPlaythroughEngine'

export type SceneSlice = Pick<
  GraphState,
  'updateScene' | 'ensureSceneStored' | 'rewriteSpeakers' | 'setDocumentTitle'
>

/** Fiche enregistrée, ou déduite du dialogue tant qu'il n'en a pas. */
export function effectiveSceneSheet(state: Pick<GraphState, 'scene' | 'nodes'>): SceneSheet {
  return effectiveSheetOf(state.scene, state.nodes, useSceneCatalogStore.getState().characters)
}

/**
 * Contexte et brief qu'enverrait une suite de la réplique sélectionnée, sinon de l'ouverture :
 * ce que lisent les contrôles du graphe (context dropping, validation lore).
 */
export function openSceneContext(
  state: Pick<GraphState, 'scene' | 'nodes' | 'edges' | 'selectedNodeId'>,
): { contextSelections: SceneGeneration['contextSelections']; brief: string } {
  const selected = state.selectedNodeId
    ? state.nodes.find((node) => node.id === state.selectedNodeId && node.type === 'dialogueNode')
    : undefined
  const parentId = selected?.id ?? findPlaythroughStartNode(state.nodes, state.edges) ?? ''
  const generation = openSceneGeneration(state, parentId)
  return { contextSelections: generation.contextSelections, brief: generation.brief }
}

/** Ce qu'envoie une génération du dialogue ouvert depuis ce nœud. */
export function openSceneGeneration(
  state: Pick<GraphState, 'scene' | 'nodes'>,
  parentNodeId: string,
): SceneGeneration {
  const catalog = useSceneCatalogStore.getState()
  return buildSceneGeneration({
    sheet: effectiveSceneSheet(state),
    nodes: state.nodes,
    parentNodeId,
    characters: catalog.characters,
    mentionNames: mentionNames(catalog),
  })
}

function isReadOnly(state: GraphState): boolean {
  return state.canEditDocument === false || useAuthStore.getState().user?.role === 'guest'
}

export const createSceneSlice: StateCreator<GraphState, [], [], SceneSlice> = (set, get) => ({
  updateScene: (change) => {
    const state = get()
    if (isReadOnly(state)) return
    // Enregistrée par le front, la fiche fige la distribution qu'elle montrait.
    const next = { ...cleanFicheChoices(change(effectiveSceneSheet(state))) }
    delete next.castDeduced
    set({ scene: next, sceneDirty: true })
    get().markDirty()
  },

  ensureSceneStored: () => {
    const state = get()
    if (state.scene && !state.scene.castDeduced) return
    // Sans PNJ ni PJ, la déduction n'apprend rien : enregistrée, elle ne serait plus refaite.
    const deduced = effectiveSceneSheet(state)
    if (deduced.npcs.length === 0 && !deduced.pc) return
    get().updateScene((sheet) => sheet)
  },

  setDocumentTitle: (title) => {
    const state = get()
    if (isReadOnly(state) || !state.document) return
    const document = { ...state.document }
    if (title === null) delete document.title
    else document.title = title
    set({ document, titleDirty: true })
    get().markDirty()
  },

  rewriteSpeakers: (nodeIds, speaker) => {
    if (isReadOnly(get()) || nodeIds.length === 0) return
    // Accepter la proposition est un geste sur la fiche : elle s'enregistre avec.
    get().ensureSceneStored()
    get().runAsSingleUndoStep(() => {
      for (const nodeId of nodeIds) {
        const node = get().nodes.find((n) => n.id === nodeId)
        if (node) get().updateNode(nodeId, { data: { ...node.data, speaker } }, true)
      }
    })
    get().markDirty()
  },
})
