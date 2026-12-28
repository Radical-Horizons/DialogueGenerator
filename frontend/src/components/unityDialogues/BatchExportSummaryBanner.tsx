/**
 * Résumé de fin d'export batch (Story 5.2 AC #3, Story 5.4 download).
 */
import type { CSSProperties } from 'react'
import { theme } from '../../theme'
import { remSize } from '../../theme/uiTypography'
import { formatBatchExportSummary, readyBeforeStopLabel } from '../../utils/batchExportLabels'
import { schemaIssues } from '../../utils/graphApiErrors'
import { SchemaValidationIssueList } from '../graph/SchemaValidationIssueList'
import { RetryNotice } from '../shared/RetryNotice'
import type { BatchExportSummaryState } from '../../hooks/useBatchUnityExport'

export interface BatchExportSummaryBannerProps {
  summary: BatchExportSummaryState
  isDownloading: boolean
  onDismiss: () => void
  onRetryFailed: () => void
  onDownloadAll: () => void
  /** Titre d'une scène refusée. */
  titleOf: (documentId: string) => string
  /** « aller à » d'une erreur : ouvre la scène sur la réplique. */
  onOpenDialogue: (documentId: string, focusNodeId?: string) => void
}

const MAX_LISTED_ERRORS = 10

export function BatchExportSummaryBanner({
  summary,
  isDownloading,
  onDismiss,
  onRetryFailed,
  onDownloadAll,
  titleOf,
  onOpenDialogue,
}: BatchExportSummaryBannerProps) {
  const headline = formatBatchExportSummary(
    summary.exportedCount,
    summary.failedCount,
    summary.cancelled,
  )
  const issues = summary.failed.flatMap((item) => schemaIssues(item, item.id))

  return (
    <div
      data-testid="batch-export-summary"
      // Hors échec, le toast de fin porte déjà ce bilan au lecteur d'écran.
      role={summary.failure ? 'status' : undefined}
      style={{
        margin: '0.5rem',
        padding: '0.65rem',
        borderRadius: '6px',
        border: `1px solid ${theme.border.primary}`,
        backgroundColor: theme.background.panelHeader,
        fontSize: remSize('small'),
        color: theme.text.primary,
      }}
    >
      {summary.failure ? (
        <>
          <RetryNotice
            testId="batch-export-failure"
            message={summary.failure}
            onRetry={onRetryFailed}
            style={{ marginBottom: '0.35rem' }}
          />
          {summary.exportedCount > 0 && (
            <div style={{ marginBottom: '0.35rem' }}>{readyBeforeStopLabel(summary.exportedCount)}</div>
          )}
        </>
      ) : (
        <div style={{ fontWeight: 600, marginBottom: '0.35rem' }}>{headline}</div>
      )}
      <SchemaValidationIssueList
        issues={issues}
        variant="error"
        max={MAX_LISTED_ERRORS}
        whereOf={(issue) => (issue.document_id ? titleOf(issue.document_id) : null)}
        onReveal={(issue) => issue.document_id && onOpenDialogue(issue.document_id, issue.node_id ?? undefined)}
        testIdPrefix="batch-export-failure"
      />
      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
        {summary.exportedCount > 0 && (
          <button
            type="button"
            data-testid="batch-export-download-all"
            onClick={onDownloadAll}
            disabled={isDownloading}
            style={actionButtonStyle}
          >
            Télécharger tous
          </button>
        )}
        {isDownloading && (
          <span data-testid="batch-export-download-progress">Téléchargement en cours…</span>
        )}
        {summary.failedCount > 0 && !summary.failure && (
          <button
            type="button"
            data-testid="batch-export-retry-failures"
            onClick={onRetryFailed}
            style={actionButtonStyle}
          >
            Réexporter les échecs
          </button>
        )}
        <button type="button" data-testid="batch-export-summary-dismiss" onClick={onDismiss} style={actionButtonStyle}>
          Fermer
        </button>
      </div>
    </div>
  )
}

const actionButtonStyle: CSSProperties = {
  padding: '0.3rem 0.5rem',
  fontSize: remSize('small'),
  border: `1px solid ${theme.border.primary}`,
  borderRadius: '4px',
  backgroundColor: theme.button.default.background,
  color: theme.button.default.color,
  cursor: 'pointer',
}
