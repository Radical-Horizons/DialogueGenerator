/**
 * Adresse d'une scène ouverte (story 20.5) : `/scene?scene=<id>&vue=graphe`.
 * L'id est le nom du dialogue sans `.json`, comme `/graph-editor/:id`.
 */

import type { UnityDialogueMetadata } from '../../../types/api'
import { getDialogueDisplayTitle, normalizeDialogueFilenameKey } from '../../../utils/formatDialogueTitle'

export const SCENE_PATH = '/scene'

export type SceneView = 'script' | 'graphe' | 'jouer'

/** Seule vue livrée par le lot A ; les autres restent grisées dans la barre de vue. */
export const AVAILABLE_SCENE_VIEWS: ReadonlySet<SceneView> = new Set<SceneView>(['graphe'])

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
