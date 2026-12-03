/**
 * Région `status` invisible : lit au lecteur d'écran chaque undo / redo du graphe (story 18.4, UX-DR9).
 */
import type { CSSProperties } from 'react'
import { useGraphStore } from '../../store/graphStore'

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

export function GraphHistoryAnnouncer() {
  const announcement = useGraphStore((s) => s.historyAnnouncement)
  return (
    <span role="status" aria-live="polite" data-testid="graph-history-announcer" style={visuallyHidden}>
      {/* La clé remonte le texte à chaque opération : deux annonces identiques sont relues. */}
      {announcement ? <span key={announcement.seq}>{announcement.message}</span> : null}
    </span>
  )
}
