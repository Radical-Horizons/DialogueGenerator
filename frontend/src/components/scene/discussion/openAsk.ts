/**
 * Ouvre le tiroir « Demander » (story 20.22). Un seul tiroir à la fois : Discussion, Lot et Versions se
 * ferment dans le même rendu (sinon le tiroir qui part retire l'`inert` posé pour le nouveau) ;
 * le tiroir Contexte, état local de la scène, s'efface devant lui (`SceneShell`).
 */
import { useAskStore, type AskAccess, type AskRequest } from '../../../store/askStore'
import { useDiscussionStore } from '../../../store/discussionStore'
import { useSceneLotStore } from '../../../store/sceneLotStore'
import { useVersionsDrawerStore } from '../../../store/versionsDrawerStore'

export function openAsk(request: AskRequest, access: AskAccess): void {
  useDiscussionStore.getState().close()
  useSceneLotStore.getState().closeDrawer()
  useVersionsDrawerStore.getState().close()
  useAskStore.getState().open(request, access)
}
