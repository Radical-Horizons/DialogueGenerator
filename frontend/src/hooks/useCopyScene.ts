/**
 * « Copier la scène » (exemple) et « Dupliquer la scène » : un seul geste (story 11.4). La saisie en
 * attente part d'abord, le serveur copie la scène enregistrée, puis la copie s'ouvre. Une copie à la
 * fois sur toute l'app : l'état vit dans un store, le menu qui l'a lancée se ferme aussitôt.
 */
import { useCallback } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { create } from 'zustand'
import { copyDocument } from '../api/documents'
import { saveGraphBeforeLeaving } from '../store/utils/saveGraphBeforeLeaving'
import { failureMessage } from '../types/errors'
import { dialogueDocumentId } from '../utils/formatDialogueTitle'
import { SCENE_BINDER_QUERY_KEY } from '../utils/sceneBinderQuery'
import { SCENE_PATH, buildSceneHref, readSceneLocation } from '../utils/sceneRoute'
import { useIsSceneWriter } from './useNewScene'
import { useToast } from './useToast'

export const useCopySceneStore = create<{ copying: boolean }>(() => ({ copying: false }))

export const COPYING_SCENE = 'Copie en cours…'
export const COPY_SAVE_FAILED = "Copie annulée : la scène n'a pas pu être enregistrée."

export function useCopyScene() {
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const queryClient = useQueryClient()
  const toast = useToast()
  const canCopy = useIsSceneWriter()
  const copying = useCopySceneStore((s) => s.copying)

  const copyScene = useCallback(
    async (documentId: string) => {
      if (!canCopy || useCopySceneStore.getState().copying) return
      useCopySceneStore.setState({ copying: true })
      try {
        try {
          await saveGraphBeforeLeaving()
        } catch (saveError) {
          console.error('Copie de scène : enregistrement préalable refusé', saveError)
          toast(COPY_SAVE_FAILED, 'error')
          return
        }
        const copy = await copyDocument(dialogueDocumentId(documentId))
        // Liste relue avant d'ouvrir : une scène absente de la liste est dite introuvable.
        await queryClient.invalidateQueries({ queryKey: SCENE_BINDER_QUERY_KEY, refetchType: 'all' })
        const open = readSceneLocation(new URLSearchParams(search))
        navigate(buildSceneHref(copy.documentId, pathname === SCENE_PATH && open.sceneId ? open.view : undefined))
        toast(`Scène copiée : « ${copy.title} ».`, 'success')
      } catch (copyError) {
        toast(failureMessage('Copie impossible', copyError), 'error')
      } finally {
        useCopySceneStore.setState({ copying: false })
      }
    },
    [canCopy, navigate, pathname, queryClient, search, toast],
  )

  return { canCopy, copying, copyScene }
}
