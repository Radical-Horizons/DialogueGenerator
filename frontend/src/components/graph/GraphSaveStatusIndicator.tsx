/**
 * État d'enregistrement en mono (board `Gestes` 01) : l'état se lit dans le libellé, jamais par la
 * seule couleur de la pastille.
 */
import { theme } from '../../theme'
import { redesignAccent, redesignFont, redesignText } from '../../theme/redesignTokens'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import { useJournalAvailability } from '../../utils/graphJournal'
import { deriveGraphSaveStatus } from '../../utils/graphSaveStatus'

interface GraphSaveStatusIndicatorProps {
  activeDialogueFilename: string | null
  lastSaveError: string | null
  isGraphSaving: boolean
  hasUnsavedChanges: boolean
  /** Timestamp ms — `GraphState.lastSavedAt`. */
  lastSavedAt: number | null
  syncStatus: 'synced' | 'offline' | 'error'
}

const SAVE_PULSE_ANIMATION = 'graph-save-status-pulse'

export function GraphSaveStatusIndicator({
  activeDialogueFilename,
  lastSaveError,
  isGraphSaving,
  hasUnsavedChanges,
  lastSavedAt,
  syncStatus,
}: GraphSaveStatusIndicatorProps) {
  const online = useOnlineStatus()
  const journalAvailable = useJournalAvailability((s) => s.available)
  if (!activeDialogueFilename) return null

  const status = deriveGraphSaveStatus({
    syncStatus,
    isSaving: isGraphSaving,
    hasUnsavedChanges,
    lastSavedAt,
    lastSaveError,
    online,
    journalAvailable,
  })
  const textColor =
    status.kind === 'error'
      ? theme.state.error.color
      : status.kind === 'offline'
        ? theme.state.pending.border
        : redesignText.body
  const dotColor =
    status.kind === 'saving'
      ? redesignAccent.base
      : status.kind === 'saved'
        ? theme.state.accepted.border
        : textColor

  return (
    <span
      data-testid="graph-save-status-mono"
      data-save-status={status.kind}
      title={status.detail}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 7,
        fontFamily: redesignFont.mono,
        fontSize: '10.5px',
        letterSpacing: '0.05em',
        color: textColor,
        whiteSpace: 'nowrap',
        flexShrink: 0,
      }}
    >
      <span
        aria-hidden
        data-testid="graph-save-status-dot"
        className={status.kind === 'saving' ? SAVE_PULSE_ANIMATION : undefined}
        style={{
          width: 6,
          height: 6,
          borderRadius: 99,
          backgroundColor: dotColor,
          flexShrink: 0,
        }}
      />
      {status.label}
      {status.kind === 'saving' && (
        <style>{`@keyframes ${SAVE_PULSE_ANIMATION} { 0%, 100% { opacity: 1 } 50% { opacity: 0.25 } } .${SAVE_PULSE_ANIMATION} { animation: ${SAVE_PULSE_ANIMATION} 1.2s ease-out infinite } @media (prefers-reduced-motion: reduce) { .${SAVE_PULSE_ANIMATION} { animation: none } }`}</style>
      )}
    </span>
  )
}
