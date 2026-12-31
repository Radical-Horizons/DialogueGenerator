/**
 * Fenêtres des gestes de lot (story 20.26 lot C) : options de téléchargement,
 * aperçu de l'export, rapport de validation, journal d'export, progression de l'export, schéma
 * d'un dialogue. Pilotées par `useDialogueBatchActions`.
 */
import { type CSSProperties, type ReactNode } from 'react'
import { theme } from '../../theme'
import { layer } from '../../theme/layers'
import type { DialogueBatchActions } from '../../hooks/useDialogueBatchActions'
import { SchemaValidationPanel } from '../graph/SchemaValidationPanel'
import { BatchExportProgressBar } from './BatchExportProgressBar'
import { BatchValidationModal } from './BatchValidationModal'
import { DownloadExportOptionsPanel } from './DownloadExportOptionsPanel'
import { ExportLogsPanel } from './ExportLogsPanel'
import { ExportPreviewModal } from './ExportPreviewModal'
import { ModalFocusTrap } from '../shared/ModalFocusTrap'
import { redesignBackdrop, redesignShadow } from '../../theme/redesignTokens'

const panelStyle: CSSProperties = {
  width: 'min(420px, 96vw)',
  padding: '0.75rem',
  backgroundColor: theme.background.panel,
  border: `1px solid ${theme.border.primary}`,
  borderRadius: '8px',
  boxShadow: `0 8px 24px ${redesignShadow.a35}`,
}

/**
 * Voile modal : clic dehors ou ÉCHAP ferme ; le focus entre dans la fenêtre à l'ouverture et
 * revient à l'élément qui l'avait (bouton ou menu qui l'a ouverte) à la fermeture.
 */
function Overlay({
  label,
  onClose,
  align,
  backdrop,
  contentStyle,
  children,
}: {
  label: string
  onClose: () => void
  align: 'center' | 'end'
  backdrop: string
  contentStyle: CSSProperties
  children: ReactNode
}) {
  return (
    <ModalFocusTrap onClose={onClose} initialFocus="panel">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className="dg-focus-panel"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: layer.batchDialog,
          backgroundColor: backdrop,
          display: 'flex',
          alignItems: align === 'center' ? 'center' : 'stretch',
          justifyContent: align === 'center' ? 'center' : 'flex-end',
          padding: align === 'center' ? '1rem' : undefined,
        }}
        onClick={onClose}
      >
        <div style={contentStyle} onClick={(e) => e.stopPropagation()}>
          {children}
        </div>
      </div>
    </ModalFocusTrap>
  )
}

export function DialogueBatchDialogs({
  actions,
  titleOf,
}: {
  actions: DialogueBatchActions
  titleOf: (documentId: string) => string
}) {
  const { batch, batchValidation, batchPreview, schemaPanel, openFromValidationReport: openDialogue } = actions

  return (
    <>
      <SchemaValidationPanel
        isOpen={schemaPanel.isOpen}
        isLoading={schemaPanel.isLoading}
        isValid={schemaPanel.isValid}
        issues={schemaPanel.issues}
        warnings={schemaPanel.warnings}
        failure={schemaPanel.failure}
        whereOf={(issue) => (issue.document_id ? titleOf(issue.document_id) : null)}
        onReveal={(issue) => issue.document_id && openDialogue(issue.document_id, issue.node_id ?? undefined)}
        onClose={schemaPanel.close}
      />
      <ExportPreviewModal
        isOpen={batchPreview.isOpen}
        mode="batch"
        isLoading={batchPreview.isLoading}
        error={batchPreview.error}
        batchPreview={batchPreview.preview}
        onClose={batchPreview.close}
        onOpenDialogue={openDialogue}
      />
      {actions.showDownloadOptionsPanel && (
        <Overlay
          label="Options de téléchargement"
          onClose={() => actions.setShowDownloadOptionsPanel(false)}
          align="center"
          backdrop={redesignBackdrop.a45}
          contentStyle={panelStyle}
        >
          <DownloadExportOptionsPanel options={actions.downloadOptions} onChange={actions.setDownloadOptions} />
        </Overlay>
      )}
      {batch.isBatchExporting && batch.batchProgress && (
        <BatchExportProgressBar progress={batch.batchProgress} onStop={batch.cancelBatchExport} />
      )}
      {(batchValidation.isValidating || batchValidation.report) && (
        <BatchValidationModal
          open={actions.showValidationReport || batchValidation.isValidating || Boolean(batchValidation.report)}
          isValidating={batchValidation.isValidating}
          progress={batchValidation.progress}
          report={batchValidation.report}
          onCancel={batchValidation.cancelBatchValidation}
          onClose={actions.closeValidationReport}
          onOpenDialogue={openDialogue}
          titleOf={titleOf}
        />
      )}
      {actions.showExportLogsPanel && (
        <Overlay
          label="Journal d'export"
          onClose={() => actions.setShowExportLogsPanel(false)}
          align="end"
          backdrop={redesignBackdrop.a55}
          contentStyle={{
            width: 'min(520px, 96vw)',
            height: '100%',
            backgroundColor: theme.background.panel,
            borderLeft: `1px solid ${theme.border.primary}`,
            overflow: 'auto',
          }}
        >
          <ExportLogsPanel onClose={() => actions.setShowExportLogsPanel(false)} onOpenDialogue={openDialogue} />
        </Overlay>
      )}
    </>
  )
}
