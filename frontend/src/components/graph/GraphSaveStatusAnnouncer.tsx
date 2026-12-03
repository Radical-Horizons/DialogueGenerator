/**
 * Annonce l'état d'enregistrement du graphe au lecteur d'écran (story 18.8, UX-DR4).
 * Région `status` : un état informatif n'est lu qu'après 1,5 s sans changement (une rafale de
 * frappe n'annonce rien). Région `alert` : l'échec est lu tout de suite, avec le message serveur.
 * Un état déjà annoncé ne l'est pas deux fois de suite.
 */
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { useGraphStore } from '../../store/graphStore'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import { useJournalAvailability } from '../../utils/graphJournal'
import {
  deriveGraphSaveStatus,
  saveStatusAnnouncement,
  type GraphSaveStatusKind,
} from '../../utils/graphSaveStatus'

export const SAVE_STATUS_ANNOUNCE_DELAY_MS = 1500

const visuallyHidden: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
  border: 0,
}

interface Announcement {
  seq: number
  message: string
}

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

  const [polite, setPolite] = useState<Announcement | null>(null)
  const [alert, setAlert] = useState<Announcement | null>(null)
  const lastAnnounced = useRef<{ kind: GraphSaveStatusKind; message: string } | null>(null)
  const seq = useRef(0)

  // Un autre dialogue repart de zéro : son premier « Enregistré » n'a rien à rattraper.
  // Les régions se vident aussi : une alerte de l'ancien dialogue ne doit plus être lisible.
  useEffect(() => {
    lastAnnounced.current = null
    setPolite(null)
    setAlert(null)
  }, [dialogueKey])

  const { kind, label, detail, clock } = status
  useEffect(() => {
    if (!hasDialogue) return undefined
    const announce = () => {
      const current = { kind, label, detail, clock }
      const message = saveStatusAnnouncement(current, lastAnnounced.current?.kind ?? null)
      if (!message || lastAnnounced.current?.message === message) return
      lastAnnounced.current = { kind, message }
      seq.current += 1
      const next = { seq: seq.current, message }
      if (kind === 'error') setAlert(next)
      else setPolite(next)
    }
    if (kind === 'error') {
      announce()
      return undefined
    }
    const timer = window.setTimeout(announce, SAVE_STATUS_ANNOUNCE_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [dialogueKey, hasDialogue, kind, label, detail, clock])

  return (
    <>
      <span role="status" aria-live="polite" data-testid="graph-save-status-announcer" style={visuallyHidden}>
        {polite ? <span key={polite.seq}>{polite.message}</span> : null}
      </span>
      <span role="alert" data-testid="graph-save-status-alert" style={visuallyHidden}>
        {alert ? <span key={alert.seq}>{alert.message}</span> : null}
      </span>
    </>
  )
}
