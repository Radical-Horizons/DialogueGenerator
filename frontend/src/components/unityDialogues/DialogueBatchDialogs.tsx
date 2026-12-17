/**
 * Fenêtres des gestes de lot (story 20.26 lot C) : options d'export, options de téléchargement,
 * aperçu de l'export, rapport de validation, journal d'export, progression de l'export, schéma
 * d'un dialogue. Une seule copie pour la liste de la section Éditer et l'Accueil des scènes,
 * pilotée par `useDialogueBatchActions`.
 */
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { theme } from '../../theme'
import type { DialogueBatchActions } from '../../hooks/useDialogueBatchActions'
import { SchemaValidationPanel } from '../graph/SchemaValidationPanel'
import { BatchExportToolbar } from './BatchExportToolbar'
import { BatchValidationModal } from './BatchValidationModal'
import { DownloadExportOptionsPanel } from './DownloadExportOptionsPanel'
import { ExportLogsPanel } from './ExportLogsPanel'
import { ExportPreviewModal } from './ExportPreviewModal'
import { redesignBackdrop, redesignShadow } from '../../theme/redesignTokens'

export interface DialogueBatchDialogsProps {
  actions: DialogueBatchActions
  /** Dialogues affichés : la case « tout sélectionner » de la barre d'options en dépend. */
  visibleCount: number
}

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
  zIndex,
  align,
  backdrop,
  contentStyle,
  children,
}: {
  label: string
  onClose: () => void
  zIndex: number
  align: 'center' | 'end'
  backdrop: string
  contentStyle: CSSProperties
  children: ReactNode
}) {
  const contentRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    contentRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      onCloseRef.current()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      if (previous?.isConnected) previous.focus()
    }
  }, [])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={label}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex,
        backgroundColor: backdrop,
        display: 'flex',
        alignItems: align === 'center' ? 'center' : 'stretch',
        justifyContent: align === 'center' ? 'center' : 'flex-end',
        padding: align === 'center' ? '1rem' : undefined,
      }}
      onClick={onClose}
    >
      <div ref={contentRef} tabIndex={-1} style={{ ...contentStyle, outline: 'none' }} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  )
}

export function DialogueBatchDialogs({ actions, visibleCount }: DialogueBatchDialogsProps) {
  const { batch, batchValidation, batchPreview, docSchemaValidation } = actions
  const toolbarProps = {
    controlsHidden: true,
    checkedCount: actions.checkedCount,
    filteredCount: visibleCount,
    isBatchExporting: batch.isBatchExporting,
    batchProgress: batch.batchProgress,
    batchOptions: batch.batchOptions,
    onToggleSelectAll: actions.toggleSelectAll,
    onStartExport: actions.startExport,
    onStartValidate: actions.startValidate,
    onStartPreview: () => void actions.startPreview(),
    onCancelExport: batch.cancelBatchExport,
    onOptionsChange: batch.setBatchOptions,
    isBatchValidating: batchValidation.isValidating,
  }

  return (
    <>
      <SchemaValidationPanel
        isOpen={docSchemaValidation.isOpen}
        isLoading={docSchemaValidation.isLoading}
        isValid={docSchemaValidation.isValid}
        errors={docSchemaValidation.errors}
        errorCount={docSchemaValidation.errorCount}
        warnings={docSchemaValidation.warnings}
        structuredErrors={docSchemaValidation.structuredErrors}
        onClose={docSchemaValidation.close}
      />
      <ExportPreviewModal
        isOpen={batchPreview.previewOpen && batchPreview.previewMode === 'batch'}
        mode="batch"
        isLoading={batchPreview.previewLoading}
        error={batchPreview.previewError}
        batchPreview={batchPreview.batchPreview}
        onClose={batchPreview.closePreview}
      />
      {batch.showOptionsPanel && (
        <Overlay
          label="Options export batch"
          onClose={() => batch.setShowOptionsPanel(false)}
          zIndex={1850}
          align="center"
          backdrop={redesignBackdrop.a45}
          contentStyle={panelStyle}
        >
          <BatchExportToolbar
            {...toolbarProps}
            showOptionsPanel
            onToggleOptions={() => batch.setShowOptionsPanel(false)}
          />
        </Overlay>
      )}
      {actions.showDownloadOptionsPanel && (
        <Overlay
          label="Options téléchargement"
          onClose={() => actions.setShowDownloadOptionsPanel(false)}
          zIndex={1850}
          align="center"
          backdrop={redesignBackdrop.a45}
          contentStyle={panelStyle}
        >
          <DownloadExportOptionsPanel options={actions.downloadOptions} onChange={actions.setDownloadOptions} />
        </Overlay>
      )}
      {batch.isBatchExporting && (
        <BatchExportToolbar
          {...toolbarProps}
          showOptionsPanel={false}
          onToggleOptions={() => batch.setShowOptionsPanel(true)}
        />
      )}
      {(batchValidation.isValidating || batchValidation.report) && (
        <BatchValidationModal
          open={actions.showValidationReport || batchValidation.isValidating || Boolean(batchValidation.report)}
          isValidating={batchValidation.isValidating}
          progress={batchValidation.progress}
          report={batchValidation.report}
          onCancel={batchValidation.cancelBatchValidation}
          onClose={actions.closeValidationReport}
          onOpenDialogue={actions.openFromValidationReport}
        />
      )}
      {actions.showExportLogsPanel && (
        <Overlay
          label="Logs d'export"
          onClose={() => actions.setShowExportLogsPanel(false)}
          zIndex={1900}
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
          <ExportLogsPanel onClose={() => actions.setShowExportLogsPanel(false)} />
        </Overlay>
      )}
    </>
  )
}
