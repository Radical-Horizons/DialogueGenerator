/**
 * Diagnostics continus de la scène ouverte (story 20.14) : un seul abonné au `document` du graphe,
 * recalcul 300 ms après la dernière modification, aucun appel réseau. Popover « Santé de la
 * scène », barre d'état et marques du Script et de la carte lisent ce store, jamais un calcul à eux.
 *
 * S'y range aussi la dernière vérification de l'export Unity (`validate-schema`), lancée à la
 * demande depuis le popover.
 */
import { create } from 'zustand'
import type { StoreApi, UseBoundStore } from 'zustand'
import type { GraphState } from './types/graphState'
import {
  computeSceneDiagnostics,
  EMPTY_SCENE_DIAGNOSTICS,
  type SceneDiagnostic,
  type SceneDiagnostics,
} from '../utils/sceneDiagnostics'
import type { SchemaValidationIssue } from '../types/graph'
import { sameJson } from '../utils/sameJson'

export const SCENE_DIAGNOSTICS_DELAY_MS = 300

export type ExportCheck =
  | { status: 'idle' }
  | { status: 'running' }
  | { status: 'valid'; at: string; stale?: boolean }
  | { status: 'invalid'; at: string; issues: SchemaValidationIssue[]; stale?: boolean }
  | { status: 'failed'; message: string }

interface SceneDiagnosticsState {
  documentId: string | null
  diagnostics: SceneDiagnostics
  /** Erreur de chaque réponse marquée, par `nodeId|choiceKey` (une seule : la première). */
  byChoice: Map<string, SceneDiagnostic>
  /** Erreur d'une réplique elle-même (réplique vide, suite introuvable), par `nodeId`. */
  byNode: Map<string, SceneDiagnostic>
  /** Nombre de recalculs faits (tests, preuve du délai). */
  computeCount: number
  exportCheck: ExportCheck
  setExportCheck: (check: ExportCheck) => void
}

const emptyIndex = () => new Map<string, SceneDiagnostic>()

export const useSceneDiagnosticsStore = create<SceneDiagnosticsState>()((set) => ({
  documentId: null,
  diagnostics: EMPTY_SCENE_DIAGNOSTICS,
  byChoice: emptyIndex(),
  byNode: emptyIndex(),
  computeCount: 0,
  exportCheck: { status: 'idle' },
  setExportCheck: (exportCheck) => set({ exportCheck }),
}))

export const choiceDiagnosticKey = (nodeId: string, choiceKey: string) => `${nodeId}|${choiceKey}`

/** Erreur à marquer sur la réplique elle-même, ou `null`. */
export const selectNodeDiagnostic =
  (nodeId: string) =>
  (state: SceneDiagnosticsState): SceneDiagnostic | null =>
    state.byNode.get(nodeId) ?? null

/** Erreurs des réponses d'une réplique, par `choiceKeyOf` (marques du Script et de la carte). */
export function useChoiceDiagnostics(nodeId: string): (choiceKey: string) => SceneDiagnostic | null {
  const byChoice = useSceneDiagnosticsStore((s) => s.byChoice)
  return (choiceKey) => byChoice.get(choiceDiagnosticKey(nodeId, choiceKey)) ?? null
}

function documentNodesOf(state: GraphState): unknown {
  return (state.document as { nodes?: unknown } | null)?.nodes
}

function apply(documentId: string | null, nodes: unknown): void {
  const diagnostics = computeSceneDiagnostics(nodes)
  const known = useSceneDiagnosticsStore.getState()
  // Mêmes diagnostics : mêmes objets, pour que ni le Script ni les cartes ne se redessinent.
  if (known.documentId === documentId && sameJson(known.diagnostics, diagnostics)) {
    useSceneDiagnosticsStore.setState({ computeCount: known.computeCount + 1 })
    return
  }
  const byChoice = emptyIndex()
  const byNode = emptyIndex()
  for (const diagnostic of diagnostics.errors) {
    if (diagnostic.choiceKey !== null) {
      const key = choiceDiagnosticKey(diagnostic.nodeId, diagnostic.choiceKey)
      // Une réponse a une marque : la cible introuvable passe avant « vide mais reliée ».
      const current = byChoice.get(key)
      if (!current || (current.kind !== 'missing-target' && diagnostic.kind === 'missing-target')) {
        byChoice.set(key, diagnostic)
      }
    } else if (!byNode.has(diagnostic.nodeId) || diagnostic.kind === 'empty-line') {
      byNode.set(diagnostic.nodeId, diagnostic)
    }
  }
  useSceneDiagnosticsStore.setState((s) => ({
    documentId,
    diagnostics,
    byChoice,
    byNode,
    computeCount: s.computeCount + 1,
  }))
}

type GraphStore = UseBoundStore<StoreApi<GraphState>>

let pending: ReturnType<typeof setTimeout> | null = null

/** Store du graphe suivi, posé par `installSceneDiagnostics` (appelé une fois par `graphStore.ts`). */
let installedStore: GraphStore | null = null

/** Recalcule tout de suite (sortie d'un test, vérification à la demande). */
export function flushSceneDiagnostics(store: GraphStore | null = installedStore): void {
  if (!store) return
  if (pending !== null) {
    clearTimeout(pending)
    pending = null
  }
  const state = store.getState()
  apply(state.documentId, documentNodesOf(state))
}

/**
 * Abonnement unique au document du graphe. Un autre dialogue efface aussitôt les diagnostics du
 * précédent (ids répétés d'un dialogue à l'autre) et la dernière vérification d'export.
 */
export function installSceneDiagnostics(store: GraphStore): () => void {
  installedStore = store
  const initial = store.getState()
  if (initial.document) apply(initial.documentId, documentNodesOf(initial))
  const unsubscribe = store.subscribe((state, previous) => {
    if (state.documentId !== previous.documentId) {
      useSceneDiagnosticsStore.setState({
        documentId: state.documentId,
        diagnostics: EMPTY_SCENE_DIAGNOSTICS,
        byChoice: emptyIndex(),
        byNode: emptyIndex(),
        exportCheck: { status: 'idle' },
      })
    } else if (state.document === previous.document) {
      return
    } else {
      // Le document a changé depuis la dernière vérification : son résultat ne vaut plus que pour avant.
      const check = useSceneDiagnosticsStore.getState().exportCheck
      if ((check.status === 'valid' || check.status === 'invalid') && !check.stale) {
        useSceneDiagnosticsStore.setState({ exportCheck: { ...check, stale: true } })
      }
    }
    if (pending !== null) clearTimeout(pending)
    pending = setTimeout(() => {
      pending = null
      const latest = store.getState()
      apply(latest.documentId, documentNodesOf(latest))
    }, SCENE_DIAGNOSTICS_DELAY_MS)
  })
  return () => {
    if (installedStore === store) installedStore = null
    unsubscribe()
    if (pending !== null) clearTimeout(pending)
    pending = null
  }
}

