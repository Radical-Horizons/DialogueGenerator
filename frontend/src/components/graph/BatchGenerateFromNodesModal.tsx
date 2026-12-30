/**
 * Modal progression / rapport génération batch multi-parents (Story 8.9 / FR88).
 */
import { theme } from '../../theme'
import type { BatchGenerateProgress } from '../../hooks/useBatchGenerateFromNodes'
import type { BatchGenerateReport } from '../../api/batchNodeGeneration'
import { useBatchNodeGenerationJobStore } from '../../store/batchNodeGenerationJobStore'
import { redesignBackdrop, redesignShadow } from '../../theme/redesignTokens'
import { ModalFocusTrap } from '../shared/ModalFocusTrap'
import { layer } from '../../theme/layers'
import { generatedLotSummary } from '../../utils/batchReportLabels'
import { countLabel } from '../../utils/countLabel'

const ITEM_STATUS_LABEL: Record<BatchGenerateReport['items'][number]['status'], string> = {
  ok: 'générée',
  error: 'échec',
  skipped: 'ignorée',
  cancelled: 'annulée',
}

export interface BatchGenerateFromNodesModalProps {
  open: boolean
  isGenerating: boolean
  progress: BatchGenerateProgress | null
  report: BatchGenerateReport | null
  onClose: () => void
  onCancel: () => void
  onRetryFailed: () => void
}

export function BatchGenerateFromNodesModal({
  open,
  isGenerating,
  progress,
  report,
  onClose,
  onCancel,
  onRetryFailed,
}: BatchGenerateFromNodesModalProps) {
  const interrupted = useBatchNodeGenerationJobStore((s) => s.status === 'interrupted')

  // Ni suivi ni rapport (suivi coupé) : la fenêtre n'aurait rien à dire.
  if (!open || (!isGenerating && !report)) return null

  const failedCount = report?.error_count ?? 0
  const pendingCount = report ? report.items.length - report.ok_count : 0
  const summary =
    report &&
    generatedLotSummary(report)

  return (
    <ModalFocusTrap onClose={onClose} initialFocus="panel">
      <div
        role="dialog"
        tabIndex={-1}
        className="dg-focus-panel"
        aria-modal="true"
        aria-label="Génération en lot"
        data-testid="batch-generate-modal"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: layer.batchDialog,
          backgroundColor: redesignBackdrop.a45,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1rem',
        }}
        onClick={onClose}
      >
        <div
          style={{
            minWidth: 320,
            maxWidth: 520,
            maxHeight: '80vh',
            overflow: 'auto',
            backgroundColor: theme.background.secondary,
            color: theme.text.primary,
            borderRadius: 8,
            border: `1px solid ${theme.border.primary}`,
            padding: '1rem 1.25rem',
            boxShadow: `0 8px 24px ${redesignShadow.a35}`,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <h3 style={{ margin: '0 0 0.75rem', fontSize: '1.05rem' }}>
            Génération en lot
          </h3>

          {isGenerating && progress && (
            <div data-testid="batch-generate-progress" style={{ marginBottom: '0.75rem' }}>
              <div style={{ fontSize: '0.9rem', marginBottom: 6 }}>
                {progress.detail || `Réplique ${progress.current}/${progress.total}`}
              </div>
              <div
                style={{
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: theme.background.tertiary,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${
                      progress.total > 0
                        ? Math.min(100, (100 * progress.current) / progress.total)
                        : 0
                    }%`,
                    backgroundColor: theme.state.info.color,
                    transition: 'width var(--dg-motion-base, 160ms) ease',
                  }}
                />
              </div>
              <button
                type="button"
                data-testid="batch-generate-cancel"
                onClick={onCancel}
                style={{
                  marginTop: 10,
                  padding: '0.35rem 0.75rem',
                  borderRadius: 6,
                  border: `1px solid ${theme.border.primary}`,
                  background: theme.button.default.background,
                  color: theme.button.default.color,
                  cursor: 'pointer',
                }}
              >
                Annuler
              </button>
            </div>
          )}

          {report && !isGenerating && (
            <div data-testid="batch-generate-report">
              {interrupted ? (
                <p
                  data-testid="batch-generate-interrupted"
                  style={{ margin: '0 0 0.5rem', color: theme.state.warning.color }}
                >
                  Lot interrompu par un redémarrage du serveur : {countLabel(report.ok_count, 'réplique')} de
                  départ {report.ok_count > 1 ? 'déjà traitées' : 'déjà traitée'}, {countLabel(pendingCount, 'restante')}. Rien n’a encore été ajouté au
                  graphe. « Reprendre » relance seulement les restantes.
                </p>
              ) : (
                <p style={{ margin: '0 0 0.5rem', fontWeight: 600 }}>{summary}</p>
              )}
              {report.cancelled && (
                <p style={{ margin: '0 0 0.5rem', color: theme.state.warning.color }}>Lot annulé (les répliques déjà générées sont conservées).</p>
              )}
              <ul
                style={{
                  listStyle: 'none',
                  padding: 0,
                  margin: '0 0 0.75rem',
                  fontSize: '0.85rem',
                  maxHeight: 220,
                  overflowY: 'auto',
                }}
              >
                {report.items.map((item) => (
                  <li
                    key={item.parent_node_id}
                    style={{
                      padding: '0.35rem 0',
                      borderBottom: `1px solid ${theme.border.primary}`,
                    }}
                  >
                    <strong>{item.parent_node_id}</strong> — {ITEM_STATUS_LABEL[item.status]}
                    {item.error ? ` : ${item.error}` : ''}
                    {item.warning ? ` : ${item.warning}` : ''}
                    {item.status === 'ok'
                      ? ` (${countLabel(item.nodes?.length || 0, 'réplique')})`
                      : ''}
                    {item.status === 'ok' && item.failed_choices_count
                      ? ` — ${countLabel(item.failed_choices_count, 'réponse')} à compléter : relancer la génération depuis cette réplique`
                      : ''}
                  </li>
                ))}
              </ul>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {interrupted && (
                  <button
                    type="button"
                    data-testid="batch-generate-resume"
                    onClick={() => void onRetryFailed()}
                    className="dg-btn-primary"
                    style={{ padding: '0.4rem 0.8rem', borderRadius: 6 }}
                  >
                    Reprendre
                  </button>
                )}
                {failedCount > 0 && !interrupted && (
                  <button
                    type="button"
                    data-testid="batch-generate-retry"
                    onClick={() => void onRetryFailed()}
                    className="dg-btn-primary"
                    style={{ padding: '0.4rem 0.8rem', borderRadius: 6 }}
                  >
                    Réessayer les échecs
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  style={{
                    padding: '0.4rem 0.8rem',
                    borderRadius: 6,
                    border: `1px solid ${theme.border.primary}`,
                    background: theme.button.default.background,
                    color: theme.button.default.color,
                    cursor: 'pointer',
                  }}
                >
                  Fermer
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </ModalFocusTrap>
  )
}
