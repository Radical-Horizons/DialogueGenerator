/**
 * État, par scène, des fiches choisies ou gardées dans le GDD chargé (story 15.6) : absentes, ou
 * sans plus aucune de leurs sections. Lu au serveur, sans modèle. Un contrôle jamais fait ou en
 * échec ne dit rien : jamais de fausse alerte.
 */
import { create } from 'zustand'
import * as contextAPI from '../api/context'
import type { GddSearchSelection } from '../types/sceneSearch'
import { sentSceneFiches } from '../utils/sceneFicheChoices'
import { isImposed, pageKey, sceneGddSearch } from '../utils/sceneSearch'
import type { SceneSheet } from '../utils/sceneSheet'
import { useGraphStore } from './graphStore'
import { effectiveSceneSheet } from './slices/sceneSlice'
import { openDialogueId } from './utils/dialogueOrigin'

export interface SceneFicheStatus {
  /** Ids (`pageKey`) absents du GDD. */
  missing: ReadonlySet<string>
  /** Ids dont aucune section choisie ne reste. */
  sectionsGone: ReadonlySet<string>
}

interface CheckedStatus extends SceneFicheStatus {
  /** Recherche contrôlée : la suivante a lu le GDD du moment, l'ancien état ne vaut plus pour elle. */
  searchedAt: string | null
}

interface SceneFicheStatusState {
  statuses: Record<string, CheckedStatus>
  /** Relit l'état des fiches de la scène ouverte. */
  check: () => Promise<void>
  /** La scène se ferme : au retour, le GDD aura pu changer, rien ne se montre avant un contrôle. */
  forget: () => void
}

const NOTHING: SceneFicheStatus = { missing: new Set(), sectionsGone: new Set() }

const searchedAtOf = (sheet: SceneSheet): string | null => sceneGddSearch(sheet)?.searchedAt ?? null

/** État à montrer pour cette fiche de scène ; vide tant qu'aucun contrôle ne la concerne. */
export function sceneFicheStatusOf(status: CheckedStatus | undefined, sheet: SceneSheet): SceneFicheStatus {
  if (!status) return NOTHING
  const current = searchedAtOf(sheet)
  // Après « Effacer », les fiches gardées sont celles déjà contrôlées.
  return current === null || current === status.searchedAt ? status : NOTHING
}

/** Fiches à contrôler ; `null` s'il n'y en a pas. COMPLET n'y change rien : `full_ids` reste dehors. */
function checkedSelection(sheet: SceneSheet): GddSearchSelection | null {
  const selection = sentSceneFiches(sheet)
  if (!selection) return null
  const { selected_elements, searched } = selection
  const chosen = Object.values(selected_elements).some((group) => Object.values(group).some((item) => !isImposed(item)))
  return chosen ? { selected_elements, ...(searched === undefined ? {} : { searched }) } : null
}

/** Change quand l'état est à relire : fiches choisies, gardées, ou nouvelle recherche ; `null` sans fiche. */
export function ficheStatusKey(sheet: SceneSheet): string | null {
  const selection = checkedSelection(sheet)
  if (!selection) return null
  const ids = Object.entries(selection.selected_elements).flatMap(([type, group]) =>
    Object.values(group).map((element) => `${type}:${pageKey(element.id)}`),
  )
  return [searchedAtOf(sheet) ?? '', ...ids.sort()].join('|')
}

const idSet = (byType: Record<string, string[]>): Set<string> => new Set(Object.values(byType).flat().map(pageKey))

export const useSceneFicheStatusStore = create<SceneFicheStatusState>((set) => {
  /** Dernier contrôle parti, par scène : une réponse dépassée est ignorée. */
  const latest: Record<string, number> = {}

  const put = (dialogueId: string, status: CheckedStatus | null) =>
    set((state) => {
      const statuses = { ...state.statuses }
      if (status) statuses[dialogueId] = status
      else delete statuses[dialogueId]
      return { statuses }
    })

  return {
    statuses: {},

    forget: () => {
      for (const dialogueId of Object.keys(latest)) latest[dialogueId] += 1
      set({ statuses: {} })
    },

    check: async () => {
      const graph = useGraphStore.getState()
      const dialogueId = openDialogueId(graph)
      if (!dialogueId || graph.isLoading) return
      const rank = (latest[dialogueId] ?? 0) + 1
      latest[dialogueId] = rank
      const sheet = effectiveSceneSheet(graph)
      const selection = checkedSelection(sheet)
      if (!selection) {
        put(dialogueId, null)
        return
      }
      try {
        const { missing, sections_gone } = await contextAPI.chosenFichesStatus(selection)
        if (latest[dialogueId] !== rank) return
        put(dialogueId, { missing: idSet(missing), sectionsGone: idSet(sections_gone), searchedAt: searchedAtOf(sheet) })
      } catch (error) {
        console.warn('[SceneFicheStatus] Fiches choisies non contrôlées :', error)
        if (latest[dialogueId] === rank) put(dialogueId, null)
      }
    },
  }
})
