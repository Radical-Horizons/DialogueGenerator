/**
 * Restaurer une version entière (story 10.5) : ce qui attend s'enregistre d'abord, pour que le
 * serveur garde bien l'état remplacé, puis la version entre dans la scène en une étape d'annulation.
 */
import { showUndoToast } from '../../hooks/useNodeRemovalToast'
import type { SceneVersionContent } from '../../types/sceneVersions'
import { useGraphStore } from '../graphStore'
import { followShownTexts } from '../writeSlotStore'
import { isDialogueOpen, isGraphLeft } from './dialogueOrigin'
import { saveGraphBeforeLeaving } from './saveGraphBeforeLeaving'

/** Faux si la scène a changé entre-temps ou ne s'écrit pas ; rejette si l'enregistrement échoue. */
export async function restoreSceneVersionInScene(
  documentId: string,
  version: SceneVersionContent,
  toastMessage: string,
): Promise<boolean> {
  const before = useGraphStore.getState()
  if (before.hasUnsavedChanges || before.isSaving) await saveGraphBeforeLeaving()
  const state = useGraphStore.getState()
  if (isGraphLeft(state) || !isDialogueOpen({ documentId, label: '' }, state)) return false
  const step = state.restoreSceneVersion(version)
  if (!step) return false
  followShownTexts()
  showUndoToast(toastMessage, step)
  return true
}
