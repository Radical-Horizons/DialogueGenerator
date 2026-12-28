/**
 * Ce qu'un lecteur d'écran doit dire sans que le focus bouge : toasts, enregistrement, annulation,
 * génération, lot. Une seule voix pour toute l'application (`components/shared/Announcer.tsx`), montée
 * hors de ce qu'un tiroir rend `inert` : une zone posée dans la scène s'y tairait.
 *
 * Un événement = un appel à `announce`, fait là où il se produit. Le même texte affiché ailleurs ne
 * porte alors ni `role="status"`, ni `role="alert"`, ni `aria-live` : il serait lu deux fois.
 */
import { create } from 'zustand'

export type AnnouncementSource = 'toast' | 'save' | 'history' | 'generation' | 'lot'

export interface Announcement {
  id: number
  message: string
  source: AnnouncementSource
  /** Lu tout de suite, quitte à couper la phrase en cours : échecs seulement. */
  urgent: boolean
}

export const useAnnouncerStore = create<{ announcements: Announcement[] }>(() => ({ announcements: [] }))

let nextId = 0

export function announce(message: string, source: AnnouncementSource, { urgent = false } = {}): void {
  const text = message.replace(/\s*\n+\s*/g, '. ').trim()
  if (!text) return
  nextId += 1
  const announcement = { id: nextId, message: text, source, urgent }
  useAnnouncerStore.setState(({ announcements }) => ({ announcements: [...announcements, announcement] }))
}

export function forgetAnnouncement(id: number): void {
  useAnnouncerStore.setState(({ announcements }) => ({ announcements: announcements.filter((one) => one.id !== id) }))
}

/** Ce qui ne vaut plus (scène quittée) ne doit pas rester lisible. */
export function forgetAnnouncementsOf(source: AnnouncementSource): void {
  useAnnouncerStore.setState(({ announcements }) => {
    const kept = announcements.filter((one) => one.source !== source)
    return kept.length === announcements.length ? {} : { announcements: kept }
  })
}
