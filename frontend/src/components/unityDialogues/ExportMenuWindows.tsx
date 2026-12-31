/** Fenêtres du menu « Exports » de l'Accueil : journal d'export (volet de droite) et options de téléchargement. */
import { type CSSProperties, type ReactNode } from 'react'
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import { useAppPageSize } from '../../hooks/useAppPageSize'
import { theme } from '../../theme'
import { layer } from '../../theme/layers'
import {
  redesignBackdrop,
  redesignControl,
  redesignRadius,
  redesignShadow,
  redesignSpacing,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import { settingsOutlineButton } from '../settings/settingsStyles'
import { ModalFocusTrap } from '../shared/ModalFocusTrap'
import { DownloadExportOptionsPanel, type DownloadExportOptionsPanelProps } from './DownloadExportOptionsPanel'
import { ExportLogsPanel } from './ExportLogsPanel'

const panelStyle: CSSProperties = {
  width: 'min(420px, 100%)',
  boxSizing: 'border-box',
  padding: redesignSpacing.lg,
  backgroundColor: redesignSurface.panel,
  border: `1px solid ${redesignControl.border}`,
  borderRadius: redesignRadius.frame,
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

export function DownloadOptionsWindow({ onClose, ...panel }: DownloadExportOptionsPanelProps & { onClose: () => void }) {
  const { stacked } = useAppPageSize()
  return (
    <Overlay
      label="Options de téléchargement"
      onClose={onClose}
      align="center"
      backdrop={redesignBackdrop.a45}
      contentStyle={panelStyle}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: redesignSpacing.md,
          marginBottom: redesignSpacing.md,
        }}
      >
        <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 600, color: redesignText.strong }}>
          Options de téléchargement
        </h2>
        <button type="button" onClick={onClose} style={{ ...settingsOutlineButton, minHeight: stacked ? TOUCH_TARGET_MIN_PX : 32 }}>
          Fermer
        </button>
      </div>
      <DownloadExportOptionsPanel {...panel} />
    </Overlay>
  )
}

export function ExportLogsWindow({
  onClose,
  onOpenDialogue,
}: {
  onClose: () => void
  onOpenDialogue: (documentId: string, focusNodeId?: string) => void
}) {
  return (
    <Overlay
      label="Journal d'export"
      onClose={onClose}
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
      <ExportLogsPanel onClose={onClose} onOpenDialogue={onOpenDialogue} />
    </Overlay>
  )
}
