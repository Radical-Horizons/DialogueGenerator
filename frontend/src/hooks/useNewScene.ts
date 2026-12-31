/**
 * Nouvelle scène (story 20.5, lot C) : ALT+N, « + » du classeur, bouton de l'Accueil, « Garder
 * comme scène » d'un essai A/B.
 * Un seul geste à la fois sur toute l'app : l'état vit dans un store, pas dans le composant.
 */
import { useCallback } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { create } from 'zustand'
import { useAuthStore } from '../store/authStore'
import { saveGraphBeforeLeaving } from '../store/utils/saveGraphBeforeLeaving'
import { failureMessage, readApiError } from '../types/errors'
import { createScene, type NewSceneSource } from '../utils/createScene'
import { SCENE_PATH, buildSceneHref } from '../utils/sceneRoute'
import { useToast } from './useToast'
import { SCENE_BINDER_QUERY_KEY } from '../utils/sceneBinderQuery'

interface NewSceneState {
  creating: boolean
  error: string | null
  clearError: () => void
  /** Scène créée vide dont le titre attend le curseur : `SceneTitleField` la prend une fois, chargement fini. */
  titleToWrite: string | null
}

export const useNewSceneStore = create<NewSceneState>((set) => ({
  creating: false,
  error: null,
  clearError: () => set({ error: null }),
  titleToWrite: null,
}))

export const NEW_SCENE_FORBIDDEN = "Création refusée : ce compte ne peut pas créer de scène."

export const NEW_SCENE_SAVE_FAILED =
  "La saisie en cours n'a pas pu être enregistrée : aucune scène n'a été créée. Attendre l'enregistrement, puis réessayer."

/** Même règle que la pastille de compte : invité ou session absente = lecture seule. */
export function useIsSceneWriter(): boolean {
  return useAuthStore((s) => Boolean(s.isAuthenticated && s.user && s.user.role !== 'guest'))
}

export function useNewScene() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const queryClient = useQueryClient()
  const toast = useToast()
  const canCreate = useIsSceneWriter()
  const creating = useNewSceneStore((s) => s.creating)
  const error = useNewSceneStore((s) => s.error)

  const createNewScene = useCallback(async (source?: NewSceneSource) => {
    // Verrou synchrone : un second geste pendant la création ne fait rien.
    if (!canCreate || useNewSceneStore.getState().creating) return
    useNewSceneStore.setState({ creating: true, error: null })
    // Hors de `/scene`, ni Accueil ni classeur pour afficher l'échec : il passe aussi en toast.
    const fail = (message: string) => {
      useNewSceneStore.setState({ error: message })
      if (pathname !== SCENE_PATH) toast(message, 'error')
    }
    try {
      try {
        await saveGraphBeforeLeaving()
      } catch (saveError) {
        console.error('Nouvelle scène : enregistrement préalable refusé', saveError)
        fail(NEW_SCENE_SAVE_FAILED)
        return
      }
      const { documentId } = await createScene(source)
      // Toutes les copies du classeur, même hors écran : sinon `/scene` s'ouvrirait sur une
      // liste périmée et dirait la scène introuvable le temps de la relire.
      await queryClient.invalidateQueries({ queryKey: SCENE_BINDER_QUERY_KEY, refetchType: 'all' })
      if (!source) useNewSceneStore.setState({ titleToWrite: documentId })
      navigate(buildSceneHref(documentId))
    } catch (createError) {
      fail(readApiError(createError).status === 403 ? NEW_SCENE_FORBIDDEN : failureMessage('Création impossible', createError))
    } finally {
      useNewSceneStore.setState({ creating: false })
    }
  }, [canCreate, navigate, pathname, queryClient, toast])

  return { canCreate, creating, error, createNewScene }
}
