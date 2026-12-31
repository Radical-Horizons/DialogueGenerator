/**
 * Fenêtres des gestes de lot (story 20.26 lot C) : options de téléchargement,
 * aperçu de l'export, rapport de validation, journal d'export, progression de l'export, schéma
 * d'un dialogue. Pilotées par `useDialogueBatchActions`, téléchargées à l'ouverture (`homeWindows`).
 */
import { DrawerErrorBoundary } from '../shared/AppErrorBoundary'
import type { DialogueBatchActions } from '../../hooks/useDialogueBatchActions'
import {
  BatchValidationModal,
  DownloadOptionsWindow,
  ExportLogsWindow,
  ExportPreviewModal,
  SchemaValidationPanel,
} from '../scene/shell/home/homeWindows'
import { BatchExportProgressBar } from './BatchExportProgressBar'

export function DialogueBatchDialogs({
  actions,
  titleOf,
}: {
  actions: DialogueBatchActions
  titleOf: (documentId: string) => string
}) {
  const { batch, batchValidation, batchPreview, schemaPanel, openFromValidationReport: openDialogue } = actions
  const closeDownloadOptions = () => actions.setShowDownloadOptionsPanel(false)
  const closeExportLogs = () => actions.setShowExportLogsPanel(false)

  return (
    <>
      {schemaPanel.isOpen && (
        <DrawerErrorBoundary inScene={false} onClose={schemaPanel.close}>
          <SchemaValidationPanel
            isOpen
            isLoading={schemaPanel.isLoading}
            isValid={schemaPanel.isValid}
            issues={schemaPanel.issues}
            warnings={schemaPanel.warnings}
            failure={schemaPanel.failure}
            whereOf={(issue) => (issue.document_id ? titleOf(issue.document_id) : null)}
            onReveal={(issue) => issue.document_id && openDialogue(issue.document_id, issue.node_id ?? undefined)}
            onClose={schemaPanel.close}
          />
        </DrawerErrorBoundary>
      )}
      {batchPreview.isOpen && (
        <DrawerErrorBoundary inScene={false} onClose={batchPreview.close}>
          <ExportPreviewModal
            isOpen
            mode="batch"
            isLoading={batchPreview.isLoading}
            error={batchPreview.error}
            batchPreview={batchPreview.preview}
            onClose={batchPreview.close}
            onOpenDialogue={openDialogue}
          />
        </DrawerErrorBoundary>
      )}
      {actions.showDownloadOptionsPanel && (
        <DrawerErrorBoundary inScene={false} onClose={closeDownloadOptions}>
          <DownloadOptionsWindow
            options={actions.downloadOptions}
            onChange={actions.setDownloadOptions}
            onClose={closeDownloadOptions}
          />
        </DrawerErrorBoundary>
      )}
      {batch.isBatchExporting && batch.batchProgress && (
        <BatchExportProgressBar progress={batch.batchProgress} onStop={batch.cancelBatchExport} />
      )}
      {(batchValidation.isValidating || batchValidation.report) && (
        // Fenêtre introuvable pendant la vérification : le rapport, à son arrivée, retente de l'ouvrir.
        <DrawerErrorBoundary
          inScene={false}
          onClose={actions.closeValidationReport}
          resetKey={batchValidation.isValidating ? 'en-cours' : 'rapport'}
        >
          <BatchValidationModal
            open
            isValidating={batchValidation.isValidating}
            progress={batchValidation.progress}
            report={batchValidation.report}
            onCancel={batchValidation.cancelBatchValidation}
            onClose={actions.closeValidationReport}
            onOpenDialogue={openDialogue}
            titleOf={titleOf}
          />
        </DrawerErrorBoundary>
      )}
      {actions.showExportLogsPanel && (
        <DrawerErrorBoundary inScene={false} onClose={closeExportLogs}>
          <ExportLogsWindow onClose={closeExportLogs} onOpenDialogue={openDialogue} />
        </DrawerErrorBoundary>
      )}
    </>
  )
}
