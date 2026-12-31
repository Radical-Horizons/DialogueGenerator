import { notifyManager, type QueryClient } from '@tanstack/react-query'

/** Clé React Query de la liste du classeur, partagée par l'enveloppe et la création de scène. */
export const SCENE_BINDER_QUERY_KEY = ['scene-binder', 'unity-dialogues'] as const

/**
 * Relit la liste des scènes, et rend la main une fois relue.
 *
 * Une première lecture encore en cours est abandonnée : React Query la réutiliserait au lieu de relire
 * (`cancelRefetch` ne vaut que si des données existent), et une scène créée entre-temps, absente de
 * cette liste, serait dite introuvable. Un seul lot : l'écran ne passe pas par « liste vide ».
 *
 * @param refetchType `all` : aussi les copies hors écran, avant d'ouvrir une scène neuve.
 */
export function reloadSceneList(queryClient: QueryClient, refetchType: 'active' | 'all' = 'active'): Promise<void> {
  return notifyManager.batch(() => {
    void queryClient.cancelQueries({ queryKey: SCENE_BINDER_QUERY_KEY })
    return queryClient.invalidateQueries({ queryKey: SCENE_BINDER_QUERY_KEY, refetchType })
  })
}
