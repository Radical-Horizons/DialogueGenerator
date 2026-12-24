/**
 * Recherche des fiches utiles à une scène (story 15.4) : lancer, interrompre, poser, effacer.
 *
 * Le résultat vit dans la fiche de scène (`gddSearch`), à côté des choix de l'auteur qu'il respecte ; ce store ne tient que ce qui n'y est pas
 * encore, par dialogue : la recherche en cours, qui survit à la fermeture du tiroir et au
 * changement de scène, l'échec à montrer, et un résultat arrivé pendant que sa scène était fermée,
 * posé à son retour. Une recherche est facturée : elle ne part que de `start`.
 */
import { create } from 'zustand'
import * as contextAPI from '../api/context'
import type {
  ElementsByType,
  SceneGddSearch,
  SceneSearchStart,
  SearchFallbackReason,
  SelectContextResponse,
  SelectedElement,
} from '../types/sceneSearch'
import { lostFiches, withNewSearch, withoutSearch } from '../utils/sceneFicheChoices'
import { buildSceneSearchRequest, hasSearchMatter, searchStartOf } from '../utils/sceneSearchRequest'
import { useAuthStore } from './authStore'
import { useGraphStore } from './graphStore'
import { mentionNames, useSceneCatalogStore } from './sceneCatalogStore'
import { sceneFicheStatusOf, useSceneFicheStatusStore } from './sceneFicheStatusStore'
import { effectiveSceneSheet } from './slices/sceneSlice'
import { classifyTurnFailure, serverError } from './utils/conversationErrors'
import { isGraphLeft, openDialogueId, openDialogueRef } from './utils/dialogueOrigin'

export interface SceneSearchRun {
  searchId: string
  /** `Date.now()` au lancement. */
  startedAt: number
}

/** Résultat qui attend sa scène, avec les fiches introuvables au lancement. */
export interface ReceivedSceneSearch {
  search: SceneGddSearch
  lostIds: string[]
}

export type SceneSearchFailure =
  | { kind: 'budget'; quota: number | null }
  | { kind: 'failed'; message: string; retry: boolean }

interface SceneSearchState {
  runs: Record<string, SceneSearchRun>
  failures: Record<string, SceneSearchFailure>
  /** Résultats arrivés hors de leur scène. */
  received: Record<string, ReceivedSceneSearch>
  /** Coût au plus donné par le serveur ; `null` tant qu'inconnu. */
  maxCostEur: number | null
  loadEstimate: () => Promise<void>
  start: () => Promise<void>
  interrupt: () => void
  erase: () => void
  /** Pose le résultat qui attendait cette scène, une fois celle-ci chargée. */
  poseReceived: (dialogueId: string) => void
}

const FALLBACK_MESSAGES: Record<Exclude<SearchFallbackReason, 'cancelled'>, string> = {
  time_limit: 'La recherche a dépassé les 2 minutes permises.',
  tool_call_limit: 'La recherche a demandé trop de lectures dans le GDD.',
  token_limit: 'La recherche a dépassé la taille permise.',
  llm_error: 'Le modèle de recherche n’a pas répondu correctement.',
  no_submission: 'Le modèle a terminé sans choisir de fiches.',
  tools_unsupported: 'Aucun modèle n’est disponible pour la recherche.',
}

function omit<T>(record: Record<string, T>, key: string): Record<string, T> {
  const rest = { ...record }
  delete rest[key]
  return rest
}

function canWrite(): boolean {
  return useGraphStore.getState().canEditDocument !== false && useAuthStore.getState().user?.role !== 'guest'
}

/** Sans la trace des outils : inutile ensuite, et la fiche doit tenir dans un enregistrement de sortie. */
function keptElements(response: SelectContextResponse): ElementsByType<SelectedElement> {
  const kept: ElementsByType<SelectedElement> = {}
  for (const [type, group] of Object.entries(response.selected_elements)) {
    kept[type] = {}
    for (const [name, element] of Object.entries(group)) {
      const { reason, proof } = element.justification
      kept[type][name] = {
        id: element.id,
        ...(element.name ? { name: element.name } : {}),
        mode: element.mode,
        section_filters: element.section_filters,
        justification: { reason, proof: proof ?? null },
        sections: element.sections,
        sections_chosen: element.sections_chosen,
      }
    }
  }
  return kept
}

async function failureOf(error: unknown): Promise<SceneSearchFailure> {
  const failure = await classifyTurnFailure(error)
  if (failure.kind === 'budget') return { kind: 'budget', quota: failure.quota }
  if (failure.kind === 'forbidden') {
    return { kind: 'failed', message: 'Vous ne pouvez pas lancer de recherche.', retry: false }
  }
  const timedOut = (error as { code?: string } | null)?.code === 'ECONNABORTED'
  const message = timedOut
    ? 'Le serveur n’a pas répondu à temps.'
    : serverError(error).status
      ? 'Le serveur n’a pas pu faire la recherche.'
      : 'Réseau indisponible : la recherche n’a pas abouti.'
  return { kind: 'failed', message, retry: true }
}

/** Le serveur ne lance plus de tour ; une demande perdue est refaite une fois. */
function stopOnServer(searchId: string): void {
  contextAPI
    .cancelSelectContext(searchId)
    .catch(() => contextAPI.cancelSelectContext(searchId))
    .catch((error: unknown) => console.warn('[SceneSearch] Arrêt non transmis au serveur :', error))
}

export const useSceneSearchStore = create<SceneSearchState>((set, get) => {
  const isCurrent = (dialogueId: string, searchId: string) => get().runs[dialogueId]?.searchId === searchId

  const fail = (dialogueId: string, failure: SceneSearchFailure) =>
    set((s) => ({ runs: omit(s.runs, dialogueId), failures: { ...s.failures, [dialogueId]: failure } }))

  return {
    runs: {},
    failures: {},
    received: {},
    maxCostEur: null,

    loadEstimate: async () => {
      if (get().maxCostEur !== null) return
      try {
        const { max_cost_eur } = await contextAPI.estimateSelectContext()
        set({ maxCostEur: max_cost_eur })
      } catch {
        // Coût absent plutôt que faux : relu à la prochaine ouverture du tiroir.
      }
    },

    start: async () => {
      const graph = useGraphStore.getState()
      const dialogueId = openDialogueId(graph)
      if (!dialogueId || get().runs[dialogueId] || !canWrite()) return
      const sheet = effectiveSceneSheet(graph)
      const nodes = graph.document?.nodes
      if (!hasSearchMatter(sheet, nodes)) return
      const searchId = crypto.randomUUID()
      const start: SceneSearchStart = searchStartOf(sheet)
      const { missing } = sceneFicheStatusOf(useSceneFicheStatusStore.getState().statuses[dialogueId], sheet)
      const lostIds = lostFiches(sheet, missing).map(({ element }) => element.id)
      set((s) => ({
        runs: { ...s.runs, [dialogueId]: { searchId, startedAt: Date.now() } },
        failures: omit(s.failures, dialogueId),
      }))
      try {
        const response = await contextAPI.selectContext(
          buildSceneSearchRequest({
            sheet,
            title: openDialogueRef(graph).label,
            nodes,
            searchId,
            dialogueId,
            catalogNames: mentionNames(useSceneCatalogStore.getState()),
            lostIds,
          }),
        )
        // Interrompue ou relancée entre-temps : ce résultat n'est plus attendu.
        if (!isCurrent(dialogueId, searchId)) return
        const reason = response.trace.fallback_reason
        if (reason === 'cancelled') {
          set((s) => ({ runs: omit(s.runs, dialogueId) }))
          return
        }
        if (reason) {
          fail(dialogueId, { kind: 'failed', message: FALLBACK_MESSAGES[reason], retry: reason !== 'tools_unsupported' })
          return
        }
        const search: SceneGddSearch = {
          elements: keptElements(response),
          searchedAt: new Date().toISOString(),
          costEur: response.cost_eur,
          start,
        }
        set((s) => ({
          runs: omit(s.runs, dialogueId),
          received: { ...s.received, [dialogueId]: { search, lostIds } },
        }))
        get().poseReceived(dialogueId)
      } catch (error) {
        if (!isCurrent(dialogueId, searchId)) return
        // Délai ou réseau coupé : le serveur cherche peut-être encore, pour rien.
        if (!serverError(error).status) stopOnServer(searchId)
        const failure = await failureOf(error)
        if (isCurrent(dialogueId, searchId)) fail(dialogueId, failure)
      }
    },

    interrupt: () => {
      const dialogueId = openDialogueId(useGraphStore.getState())
      const run = dialogueId ? get().runs[dialogueId] : undefined
      if (!dialogueId || !run) return
      set((s) => ({ runs: omit(s.runs, dialogueId) }))
      stopOnServer(run.searchId)
    },

    erase: () => {
      const dialogueId = openDialogueId(useGraphStore.getState())
      if (!dialogueId) return
      set((s) => ({ failures: omit(s.failures, dialogueId) }))
      useGraphStore.getState().updateScene(withoutSearch)
    },

    poseReceived: (dialogueId) => {
      const waiting = get().received[dialogueId]
      const graph = useGraphStore.getState()
      // Un graphe quitté reste en mémoire sans que rien ne l'enregistre : la pose attend le retour.
      if (!waiting || openDialogueId(graph) !== dialogueId || isGraphLeft(graph) || !canWrite()) return
      set((s) => ({ received: omit(s.received, dialogueId) }))
      graph.updateScene((sheet) => withNewSearch(sheet, waiting.search, waiting.lostIds))
    },
  }
})
