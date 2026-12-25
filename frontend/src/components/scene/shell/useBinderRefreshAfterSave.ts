/**
 * Relecture de la liste des scènes après un enregistrement automatique : la liste entière pour une
 * seule ligne qui a changé. Pendant l'écriture d'une scène, au plus une relecture par
 * `BINDER_REFRESH_MS`, la dernière jamais perdue. Aussitôt quand elle se voit : titre changé, scène
 * quittée, ou enregistrement d'une scène qui n'est pas celle ouverte (celui du départ).
 */
import { useEffect, useRef } from 'react'

import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { isSameScene } from '../../../utils/sceneRoute'

export const BINDER_REFRESH_MS = 30_000

export function useBinderRefreshAfterSave(sceneId: string | null, refresh: () => void): void {
  const saved = useGraphViewStore((s) => s.documentSaved)
  const refreshedAt = useRef(-Infinity)
  const refreshedTitle = useRef<string | null>(null)
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!saved) return
    const title = useGraphStore.getState().dialogueMetadata.title
    const refreshNow = () => {
      if (pending.current) clearTimeout(pending.current)
      pending.current = null
      refreshedAt.current = Date.now()
      refreshedTitle.current = useGraphStore.getState().dialogueMetadata.title
      refresh()
    }
    const wait = refreshedAt.current + BINDER_REFRESH_MS - Date.now()
    const inOpenScene = sceneId !== null && isSameScene(saved.documentId, sceneId)
    if (!inOpenScene || title !== refreshedTitle.current || wait <= 0) refreshNow()
    else pending.current ??= setTimeout(refreshNow, wait)
    // Un enregistrement, une décision : ouvrir une autre scène ne rejoue pas le dernier signal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved])

  useEffect(
    () => () => {
      if (!pending.current) return
      clearTimeout(pending.current)
      pending.current = null
      refresh()
    },
    [sceneId, refresh],
  )
}
