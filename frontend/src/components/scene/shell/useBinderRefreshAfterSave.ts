/**
 * Relecture de la liste des scènes après un enregistrement automatique : la liste entière pour une
 * seule ligne qui a changé. Pendant l'écriture d'une scène, au plus une relecture par
 * `BINDER_REFRESH_MS`, la dernière jamais perdue. Aussitôt quand elle se voit : titre changé, scène
 * quittée, ou enregistrement d'une scène qui n'est pas celle ouverte (celui du départ). Abonné hors
 * rendu : un enregistrement ne redessine pas l'enveloppe.
 */
import { useEffect, useRef } from 'react'

import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore, type DocumentSavedSignal } from '../../../store/graphViewStore'
import { isSameScene } from '../../../utils/sceneRoute'

export const BINDER_REFRESH_MS = 30_000

export function useBinderRefreshAfterSave(sceneId: string | null, refresh: () => void): void {
  const refreshedAt = useRef(-Infinity)
  const refreshedTitle = useRef<string | null>(null)
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Un enregistrement, une décision : ouvrir une autre scène ne rejoue pas le dernier signal.
  const decided = useRef<DocumentSavedSignal | null>(null)

  useEffect(() => {
    const onSaved = (saved: DocumentSavedSignal | null) => {
      if (!saved || saved === decided.current) return
      decided.current = saved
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
    }
    onSaved(useGraphViewStore.getState().documentSaved)
    return useGraphViewStore.subscribe((state) => onSaved(state.documentSaved))
  }, [sceneId, refresh])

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
