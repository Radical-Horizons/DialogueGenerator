/**
 * Adresse d'une scène ouverte (story 20.5) : `/scene?scene=<id>&vue=graphe`.
 * L'id est le nom du dialogue sans `.json` ; `/graph-editor/:id` y redirige (story 20.7).
 */

import type { UnityDialogueMetadata } from '../../../types/api'
import { getDialogueDisplayTitle, normalizeDialogueFilenameKey } from '../../../utils/formatDialogueTitle'
import { groupThousands } from '../../../utils/scriptPath'

export const SCENE_PATH = '/scene'

export type SceneView = 'script' | 'graphe' | 'jouer'

/** Vues livrées : Graphe (20.5), Script (20.6), Jouer (20.24). */
export const AVAILABLE_SCENE_VIEWS: ReadonlySet<SceneView> = new Set<SceneView>(['script', 'graphe', 'jouer'])

export const DEFAULT_SCENE_VIEW: SceneView = 'graphe'

export function sceneIdFromFilename(filename: string): string {
  return filename.replace(/\.json$/i, '')
}

export function buildSceneHref(sceneId: string | null, view: SceneView = DEFAULT_SCENE_VIEW): string {
  const params = new URLSearchParams()
  if (sceneId) params.set('scene', sceneIdFromFilename(sceneId))
  params.set('vue', view)
  return `${SCENE_PATH}?${params.toString()}`
}

export interface SceneLocation {
  sceneId: string | null
  view: SceneView
  /** La vue lue n'existe pas (absente, inconnue ou pas encore livrée) : l'adresse est à corriger. */
  viewCorrected: boolean
}

export function readSceneLocation(search: URLSearchParams): SceneLocation {
  const rawScene = search.get('scene')?.trim()
  const sceneId = rawScene ? sceneIdFromFilename(rawScene) || null : null
  const rawView = search.get('vue')
  const known = rawView !== null && AVAILABLE_SCENE_VIEWS.has(rawView as SceneView)
  return {
    sceneId,
    view: known ? (rawView as SceneView) : DEFAULT_SCENE_VIEW,
    viewCorrected: !known,
  }
}

/** Classeur : la plus récente en haut ; à égalité, l'ordre alphabétique des titres. */
export function sortScenesForBinder(scenes: readonly UnityDialogueMetadata[]): UnityDialogueMetadata[] {
  return [...scenes].sort((a, b) => {
    const byTime = Date.parse(b.modified_time) - Date.parse(a.modified_time)
    if (Number.isFinite(byTime) && byTime !== 0) return byTime
    return getDialogueDisplayTitle(a).localeCompare(getDialogueDisplayTitle(b), 'fr')
  })
}

export function isSameScene(filename: string, sceneId: string | null): boolean {
  return sceneId !== null && normalizeDialogueFilenameKey(filename) === normalizeDialogueFilenameKey(sceneId)
}

const DAY_MS = 24 * 60 * 60 * 1000

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

/**
 * Date de modification d'une scène, en capitales mono (board `Bibliotheque`) :
 * « MODIFIÉE AUJOURD'HUI · 11:24 », « MODIFIÉE HIER », « MODIFIÉE IL Y A 2 JOURS »,
 * « … IL Y A 8 MOIS », « … IL Y A 2 ANS ». `null` si la date est illisible.
 */
export function formatSceneModified(iso: string, now: Date = new Date()): string | null {
  const time = Date.parse(iso)
  if (!Number.isFinite(time)) return null
  const date = new Date(time)
  const days = Math.round((startOfDay(now) - startOfDay(date)) / DAY_MS)
  if (days <= 0) {
    const hh = String(date.getHours()).padStart(2, '0')
    const mm = String(date.getMinutes()).padStart(2, '0')
    return `MODIFIÉE AUJOURD'HUI · ${hh}:${mm}`
  }
  if (days === 1) return 'MODIFIÉE HIER'
  if (days < 30) return `MODIFIÉE IL Y A ${days} JOURS`
  const months = Math.floor(days / 30)
  if (months < 12) return `MODIFIÉE IL Y A ${months} MOIS`
  const years = Math.floor(days / 365)
  return `MODIFIÉE IL Y A ${Math.max(1, years)} ${years > 1 ? 'ANS' : 'AN'}`
}

/** « 19 RÉPLIQUES » (nœuds écrits du fichier) ; `null` si le listing ne les compte pas. */
export function sceneReplyLabel(scene: UnityDialogueMetadata): string | null {
  const count = scene.reply_count
  if (typeof count !== 'number') return null
  return `${groupThousands(count)} ${count <= 1 ? 'RÉPLIQUE' : 'RÉPLIQUES'}`
}
