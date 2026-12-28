/** Annonce au lecteur d'écran chaque undo / redo du graphe (story 18.4, UX-DR9). */
import { useEffect, useRef } from 'react'
import { announce } from '../../store/announcerStore'
import { useGraphStore } from '../../store/graphStore'

export function GraphHistoryAnnouncer() {
  const announcement = useGraphStore((s) => s.historyAnnouncement)
  const spoken = useRef(announcement)
  useEffect(() => {
    if (announcement && announcement !== spoken.current) announce(announcement.message, 'history')
    spoken.current = announcement
  }, [announcement])
  return null
}
