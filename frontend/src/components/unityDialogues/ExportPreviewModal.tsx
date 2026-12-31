/**
 * Modal preview export Unity single ou batch (Story 5.5 / FR53).
 */
import { memo, useCallback, useState } from 'react'
import { createPortal } from 'react-dom'
import { theme } from '../../theme'
import { layer } from '../../theme/layers'
import { redesignBackdrop, redesignFont, redesignRadius, redesignState } from '../../theme/redesignTokens'
import { useNarrowInlineSize } from '../../hooks/useNarrowInlineSize'
import { modalTypography } from '../../theme/responsiveChrome'
import { formatBytes } from '../../utils/formatBytes'
import { LARGE_DOWNLOAD_THRESHOLD_BYTES } from '../../utils/downloadBlob'
import type { ExportPreviewModalMode, ExportPreviewResponse, ValidateSchemaResponse } from '../../types/graph'
import type { BatchExportPreviewResponse } from '../../types/api'
import * as dialoguesAPI from '../../api/dialogues'
import { dialogueDocumentId } from '../../utils/formatDialogueTitle'
import { schemaIssues } from '../../utils/graphApiErrors'
import { RetryNotice } from '../shared/RetryNotice'
import { ModalFocusTrap } from '../shared/ModalFocusTrap'
import { SchemaValidationIssueList } from '../graph/SchemaValidationIssueList'
import { ExportPreviewJsonTree } from './ExportPreviewJsonTree'
import { useHeldFailure } from '../../hooks/useHeldFailure'

const modalStyle: React.CSSProperties = {
  position: 'fixed',
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  backgroundColor: redesignBackdrop.a60,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: layer.modal,
}

const panelStyle: React.CSSProperties = {
  backgroundColor: theme.background.elevated,
  padding: '1.5rem',
  borderRadius: '8px',
  minWidth: '420px',
  width: 'min(92vw, 760px)',
  maxHeight: '88vh',
  overflow: 'auto',
  border: `1px solid ${theme.border.primary}`,
}

export type { ExportPreviewModalMode }

export interface ExportPreviewModalProps {
  isOpen: boolean
  mode: ExportPreviewModalMode
  isLoading?: boolean
  error?: { message: string; retry: () => void } | null
  singlePreview?: ExportPreviewResponse | null
  batchPreview?: BatchExportPreviewResponse | null
  onClose: () => void
  onExport?: () => void
  /** « aller à » d'une erreur : ouvre la scène sur la réplique. */
  onOpenDialogue?: (documentId: string, focusNodeId?: string) => void
}

/** Pourquoi le schéma refuse ce fichier : rien ne se télécharge tant que ces erreurs sont là. */
function SchemaRefusal({
  validation,
  testIdPrefix,
  onReveal,
}: {
  validation: ValidateSchemaResponse
  testIdPrefix: string
  onReveal?: (nodeId: string) => void
}) {
  if (validation.is_valid) return null
  const count = validation.error_count
  return (
    <div role="alert" style={{ marginBottom: '0.75rem' }}>
      <SchemaValidationIssueList
        title={`Export Unity refusé : ${count} erreur${count > 1 ? 's' : ''}`}
        issues={schemaIssues(validation)}
        onReveal={onReveal && ((issue) => issue.node_id && onReveal(issue.node_id))}
        variant="error"
        testIdPrefix={testIdPrefix}
      />
    </div>
  )
}

export const ExportPreviewModal = memo(function ExportPreviewModal({
  isOpen,
  mode,
  isLoading = false,
  error = null,
  singlePreview = null,
  batchPreview = null,
  onClose,
  onExport,
  onOpenDialogue,
}: ExportPreviewModalProps) {
  const { ref: panelRef, isNarrow } = useNarrowInlineSize(520)
  const typo = isNarrow ? modalTypography.narrow : modalTypography.comfortable
  const [copied, setCopied] = useState(false)
  const failure = useHeldFailure(error, isLoading, isOpen)
  const [expandedBatchItems, setExpandedBatchItems] = useState<Set<string>>(() => new Set())

  const copyText =
    mode === 'single' && singlePreview ? singlePreview.json_content : null

  const handleCopy = useCallback(async () => {
    if (!copyText) return
    try {
      await navigator.clipboard.writeText(copyText)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (err) {
      console.error('Copy failed:', err)
    }
  }, [copyText])

  const handleCopyBatchItem = useCallback(
    async (documentId: string, jsonPreview: string, truncated: boolean) => {
      try {
        let text = jsonPreview
        if (truncated) {
          const full = await dialoguesAPI.previewUnityDialogueExport(documentId)
          text = full.json_content
        }
        await navigator.clipboard.writeText(text)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      } catch (err) {
        console.error('Copy failed:', err)
      }
    },
    [],
  )

  const toggleBatchItem = useCallback((documentId: string) => {
    setExpandedBatchItems((prev) => {
      const next = new Set(prev)
      if (next.has(documentId)) {
        next.delete(documentId)
      } else {
        next.add(documentId)
      }
      return next
    })
  }, [])

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) onClose()
  }

  if (!isOpen) return null

  const sizeBytes =
    mode === 'single' && singlePreview
      ? singlePreview.size_bytes
      : batchPreview?.total_size_bytes ?? 0
  const showLargeWarning = sizeBytes >= LARGE_DOWNLOAD_THRESHOLD_BYTES

  // Dans `body` : le volet du graphe, qui l'ouvre depuis « Actions ▾ », est masqué en Script et en Jouer.
  return createPortal(
    <ModalFocusTrap onClose={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-preview-modal-title"
        style={modalStyle}
        onClick={handleBackdropClick}
        data-testid="export-preview-modal"
      >
        <div
          ref={panelRef}
          onClick={(e) => e.stopPropagation()}
          style={{
            ...panelStyle,
            padding: isNarrow ? '0.9rem' : panelStyle.padding,
            minWidth: isNarrow ? 'unset' : panelStyle.minWidth,
          }}
        >
          <h3
            id="export-preview-modal-title"
            style={{
              marginTop: 0,
              marginBottom: '1rem',
              color: theme.text.primary,
              fontSize: `${typo.titleFontRem}rem`,
            }}
          >
            {mode === 'batch' ? "Aperçu de l'export en lot" : "Aperçu de l'export"}
          </h3>

          {isLoading && !failure && (
            <p
              data-testid="export-preview-loading"
              style={{ color: theme.text.secondary, fontSize: `${typo.bodyFontRem}rem` }}
            >
              Chargement…
            </p>
          )}

          {failure && (
            <RetryNotice
              testId="export-preview-error"
              message={failure.message}
              onRetry={failure.retry}
              busy={isLoading}
            />
          )}

          {showLargeWarning && (
            <p
              role="status"
              data-testid="export-preview-large-warning"
              style={{
                padding: '0.5rem 0.75rem',
                marginBottom: '1rem',
                backgroundColor: redesignState.pendingTintStrong,
                border: `1px solid ${theme.state.pending.border}`,
                borderRadius: redesignRadius.control,
                fontSize: `${typo.bodyFontRem}rem`,
              }}
            >
              Fichier volumineux (téléchargement parfois lent)
            </p>
          )}

          {mode === 'single' && singlePreview && !isLoading && (
            <div data-testid="export-preview-single-meta">
              <p style={{ fontFamily: redesignFont.mono, fontSize: `${typo.smallFontRem}rem`, color: theme.text.secondary }}>
                <span data-testid="export-preview-node-count">{singlePreview.node_count}</span> réplique
                {singlePreview.node_count !== 1 ? 's' : ''} ·{' '}
                <span data-testid="export-preview-size">{formatBytes(singlePreview.size_bytes)}</span> ·{' '}
                {singlePreview.filename}
              </p>
              <SchemaRefusal
                validation={singlePreview.validation}
                testIdPrefix="export-preview-refusal"
                onReveal={onOpenDialogue && ((nodeId) => onOpenDialogue(dialogueDocumentId(singlePreview.filename), nodeId))}
              />
              <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.75rem' }}>
                <button
                  type="button"
                  data-testid="export-preview-copy"
                  onClick={() => void handleCopy()}
                  disabled={!copyText}
                  style={{
                    padding: '0.35rem 0.75rem',
                    borderRadius: '4px',
                    border: `1px solid ${theme.border.primary}`,
                    background: theme.background.secondary,
                    cursor: copyText ? 'pointer' : 'not-allowed',
                  }}
                >
                  {copied ? 'Copié !' : 'Copier'}
                </button>
              </div>
              <ExportPreviewJsonTree jsonContent={singlePreview.json_content} />
            </div>
          )}

          {mode === 'batch' && batchPreview && !isLoading && (
            <div data-testid="export-preview-batch-summary">
              <p style={{ fontFamily: redesignFont.mono, fontSize: `${typo.smallFontRem}rem`, color: theme.text.secondary }}>
                <span data-testid="export-preview-batch-count">{batchPreview.dialogue_count}</span>{' '}
                scène{batchPreview.dialogue_count !== 1 ? 's' : ''} · Total{' '}
                <span data-testid="export-preview-batch-total-size">
                  {formatBytes(batchPreview.total_size_bytes)}
                </span>
              </p>
              <ul style={{ listStyle: 'none', padding: 0, margin: '0.75rem 0 0' }}>
                {batchPreview.items.map((item) => {
                  const expanded = expandedBatchItems.has(item.document_id)
                  return (
                    <li
                      key={item.document_id}
                      style={{
                        marginBottom: '0.5rem',
                        border: `1px solid ${theme.border.primary}`,
                        borderRadius: '6px',
                        padding: '0.5rem',
                      }}
                      data-testid={`export-preview-batch-item-${item.document_id}`}
                    >
                      <button
                        type="button"
                        style={{
                          background: 'transparent',
                          border: 'none',
                          width: '100%',
                          textAlign: 'left',
                          cursor: 'pointer',
                          color: theme.text.primary,
                        }}
                        onClick={() => toggleBatchItem(item.document_id)}
                      >
                        {expanded ? '▼' : '▶'} {item.filename}{' '}
                        <span style={{ fontFamily: redesignFont.mono, fontSize: '0.92em', color: theme.text.secondary }}>
                          — {formatBytes(item.size_bytes)} — {item.node_count} réplique{item.node_count !== 1 ? 's' : ''}
                        </span>
                      </button>
                      <SchemaRefusal
                        validation={item.validation}
                        testIdPrefix={`export-preview-refusal-${item.document_id}`}
                        onReveal={onOpenDialogue && ((nodeId) => onOpenDialogue(item.document_id, nodeId))}
                      />
                      {expanded && (
                        <div style={{ marginTop: '0.5rem' }}>
                          <button
                            type="button"
                            data-testid={`export-preview-batch-copy-${item.document_id}`}
                            onClick={() =>
                              void handleCopyBatchItem(
                                item.document_id,
                                item.json_preview,
                                item.json_preview_truncated,
                              )
                            }
                            style={{
                              marginBottom: '0.35rem',
                              padding: '0.25rem 0.5rem',
                              fontSize: '0.75rem',
                            }}
                          >
                            {item.json_preview_truncated ? 'Copier le JSON complet' : 'Copier'}
                          </button>
                          {item.json_preview_truncated && (
                            <p style={{ fontSize: '0.75rem', color: theme.text.secondary }}>
                              Aperçu coupé : « Copier le JSON complet » copie tout le fichier.
                            </p>
                          )}
                          <ExportPreviewJsonTree
                            jsonContent={item.json_preview}
                            testIdPrefix={`batch-${item.document_id}`}
                          />
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          )}

          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '0.5rem',
              marginTop: '1.25rem',
            }}
          >
            {mode === 'single' && onExport && (
              <button
                type="button"
                data-testid="export-preview-export-button"
                disabled={!singlePreview?.validation.is_valid}
                onClick={onExport}
                className="dg-btn-primary"
                style={{ padding: '0.5rem 1rem', borderRadius: '4px' }}
              >
                Exporter
              </button>
            )}
            <button
              type="button"
              data-testid="export-preview-close"
              onClick={onClose}
              style={{
                padding: '0.5rem 1rem',
                borderRadius: '4px',
                border: `1px solid ${theme.border.primary}`,
                background: theme.background.secondary,
                cursor: 'pointer',
              }}
            >
              Fermer
            </button>
          </div>
        </div>
      </div>
    </ModalFocusTrap>,
    document.body,
  )
})
