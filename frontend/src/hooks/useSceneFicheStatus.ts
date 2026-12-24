/**
 * Fiches choisies perdues et recherche à refaire de la scène ouverte (story 15.6), côté composants.
 */
import { useEffect, useMemo } from 'react'
import { useGraphStore } from '../store/graphStore'
import {
  ficheStatusKey,
  sceneFicheStatusOf,
  useSceneFicheStatusStore,
  type SceneFicheStatus,
} from '../store/sceneFicheStatusStore'
import { openDialogueId } from '../store/utils/dialogueOrigin'
import { lostFiches } from '../utils/sceneFicheChoices'
import { searchStaleReasons, type StaleReason } from '../utils/sceneSearchFreshness'
import { useSceneReadOnly } from './useSceneReadOnly'
import { useSceneSheet } from './useSceneSheet'

/** Relit l'état à l'ouverture de la scène, quand ses fiches choisies changent et au retour sur l'onglet. */
export function useSceneFicheChecks(): void {
  const { sheet } = useSceneSheet()
  const dialogueId = useGraphStore((s) => openDialogueId(s))
  const isLoading = useGraphStore((s) => s.isLoading)
  const key = useMemo(() => ficheStatusKey(sheet), [sheet])

  useEffect(() => {
    if (dialogueId && !isLoading) void useSceneFicheStatusStore.getState().check()
  }, [dialogueId, isLoading, key])

  useEffect(() => () => useSceneFicheStatusStore.getState().forget(), [dialogueId])

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void useSceneFicheStatusStore.getState().check()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])
}

export function useSceneFicheStatus(): SceneFicheStatus {
  const { sheet } = useSceneSheet()
  const dialogueId = useGraphStore((s) => openDialogueId(s))
  const status = useSceneFicheStatusStore((s) => (dialogueId ? s.statuses[dialogueId] : undefined))
  return useMemo(() => sceneFicheStatusOf(status, sheet), [status, sheet])
}

/** Raisons de refaire la recherche ; vide pour qui ne peut pas la relancer. */
export function useSearchStaleReasons(): StaleReason[] {
  const { sheet } = useSceneSheet()
  const { missing } = useSceneFicheStatus()
  const readOnly = useSceneReadOnly()
  return useMemo(
    () => (readOnly ? [] : searchStaleReasons(sheet, lostFiches(sheet, missing).map(({ name }) => name))),
    [readOnly, sheet, missing],
  )
}
