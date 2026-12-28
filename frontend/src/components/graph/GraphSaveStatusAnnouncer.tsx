/**
 * Annonce l'état d'enregistrement du graphe au lecteur d'écran (story 18.8, UX-DR4).
 * Un état informatif n'est lu qu'après 1,5 s sans changement (une rafale de frappe n'annonce rien) ;
 * l'échec est lu tout de suite, avec le message serveur.
 * Un état déjà annoncé ne l'est pas deux fois de suite.
 */
import { useEffect, useRef } from 'react'
import { announce, forgetAnnouncementsOf } from '../../store/announcerStore'
import { useGraphStore } from '../../store/graphStore'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import { useJournalAvailability } from '../../utils/graphJournal'
import {
  deriveGraphSaveStatus,
  saveStatusAnnouncement,
  type GraphSaveStatusKind,
} from '../../utils/graphSaveStatus'

export const SAVE_STATUS_ANNOUNCE_DELAY_MS = 1500

export function GraphSaveStatusAnnouncer() {
  const dialogueKey = useGraphStore((s) => s.documentId ?? s.dialogueMetadata.filename ?? null)
  const hasDialogue = dialogueKey != null
  const syncStatus = useGraphStore((s) => s.syncStatus)
  const isSaving = useGraphStore((s) => s.isSaving)
  const hasUnsavedChanges = useGraphStore((s) => s.hasUnsavedChanges)
  const lastSavedAt = useGraphStore((s) => s.lastSavedAt)
  const lastSaveError = useGraphStore((s) => s.lastSaveError)
  const online = useOnlineStatus()
  const journalAvailable = useJournalAvailability((s) => s.available)

  const status = deriveGraphSaveStatus({
    syncStatus,
    isSaving,
    hasUnsavedChanges,
    lastSavedAt,
    lastSaveError,
    online,
    journalAvailable,
  })

  const lastAnnounced = useRef<{ kind: GraphSaveStatusKind; message: string } | null>(null)

  // Un autre dialogue repart de zéro : son premier « Enregistré » n'a rien à rattraper.
  // Ses annonces s'effacent aussi : une alerte de l'ancien dialogue ne doit plus être lisible.
  useEffect(() => {
    lastAnnounced.current = null
    forgetAnnouncementsOf('save')
  }, [dialogueKey])

  const { kind, label, detail, clock } = status
  useEffect(() => {
    if (!hasDialogue) return undefined
    const speak = () => {
      const current = { kind, label, detail, clock }
      const message = saveStatusAnnouncement(current, lastAnnounced.current?.kind ?? null)
      if (!message || lastAnnounced.current?.message === message) return
      lastAnnounced.current = { kind, message }
      announce(message, 'save', { urgent: kind === 'error' })
    }
    if (kind === 'error') {
      speak()
      return undefined
    }
    const timer = window.setTimeout(speak, SAVE_STATUS_ANNOUNCE_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [dialogueKey, hasDialogue, kind, label, detail, clock])

  return null
}
