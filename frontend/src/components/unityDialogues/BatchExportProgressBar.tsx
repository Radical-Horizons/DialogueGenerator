/** Export par lot en cours : avancement et arrêt. */
import { redesignHairline, redesignSurface, redesignText } from '../../theme/redesignTokens'
import { formatBatchExportProgress } from '../../utils/batchExportOptions'
import type { BatchExportProgress } from '../../hooks/useBatchUnityExport'

export interface BatchExportProgressBarProps {
  progress: BatchExportProgress
  onStop: () => void
}

export function BatchExportProgressBar({ progress, onStop }: BatchExportProgressBarProps) {
  return (
    <div
      style={{
        // Au téléphone, l'Accueil défile en entier : la barre reste en bas de l'écran.
        position: 'sticky',
        bottom: 0,
        zIndex: 2,
        flex: 'none',
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: '6px 14px',
        borderTop: `1px solid ${redesignHairline.standard}`,
        background: redesignSurface.panel,
        color: redesignText.body,
        fontSize: '12.5px',
      }}
    >
      <span role="status" data-testid="batch-export-progress">
        {formatBatchExportProgress(progress.current, progress.total)}
      </span>
      <button
        type="button"
        data-testid="batch-export-stop"
        onClick={onStop}
        style={{
          minHeight: 44,
          padding: '0 14px',
          borderRadius: 6,
          border: `1px solid ${redesignHairline.strong}`,
          background: 'transparent',
          color: redesignText.strong,
          font: 'inherit',
          cursor: 'pointer',
        }}
      >
        Arrêter l'export
      </button>
    </div>
  )
}
