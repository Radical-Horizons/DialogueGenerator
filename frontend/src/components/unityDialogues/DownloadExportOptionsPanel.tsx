/**
 * Panneau options téléchargement export (Story 5.4 / FR52).
 */
import { useId, type CSSProperties, type ReactElement } from 'react'
import { useAppPageSize } from '../../hooks/useAppPageSize'
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import {
  redesignControl,
  redesignRadius,
  redesignSpacing,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import type { DownloadExportOptions } from '../../utils/downloadExportOptions'
import { InactiveAction } from '../shared/InactiveAction'
import { StyledSelect } from '../shared/StyledSelect'

export interface DownloadExportOptionsPanelProps {
  options: DownloadExportOptions
  onChange: (options: DownloadExportOptions) => void
}

function Row({ label, children }: { label: string; children: (id: string) => ReactElement }) {
  const id = useId()
  return (
    <div style={{ display: 'grid', gap: redesignSpacing.xs }}>
      <label htmlFor={id} style={{ margin: 0, fontSize: '13px', color: redesignText.secondary }}>
        {label}
      </label>
      {children(id)}
    </div>
  )
}

export function DownloadExportOptionsPanel({
  options,
  onChange,
}: DownloadExportOptionsPanelProps) {
  const { stacked } = useAppPageSize()
  const selectStyle: CSSProperties = {
    width: '100%',
    boxSizing: 'border-box',
    minHeight: stacked ? TOUCH_TARGET_MIN_PX : 32,
    padding: '5px 9px',
    border: `1px solid ${redesignControl.inputBorder}`,
    borderRadius: redesignRadius.control,
    backgroundColor: redesignSurface.base,
    color: redesignText.strong,
    fontFamily: 'inherit',
    fontSize: '13px',
  }
  return (
    <div data-testid="download-export-options-panel" style={{ display: 'grid', gap: redesignSpacing.md }}>
      <Row label="Format (plusieurs scènes)">
        {(id) => (
          <StyledSelect
            id={id}
            data-testid="download-option-batch-format"
            value={options.batchFormat}
            onChange={(e) =>
              onChange({
                ...options,
                batchFormat: e.target.value as DownloadExportOptions['batchFormat'],
              })
            }
            style={selectStyle}
          >
            <option value="zip">Archive ZIP</option>
            <option value="individual">Un fichier JSON par scène</option>
          </StyledSelect>
        )}
      </Row>
      <Row label="Compression ZIP">
        {(id) => (
          <InactiveAction reason={options.batchFormat === 'individual' ? "Réservé à l'archive ZIP." : null}>
            <StyledSelect
              id={id}
              data-testid="download-option-zip-compression"
              value={options.zipCompression}
              onChange={(e) =>
                onChange({
                  ...options,
                  zipCompression: e.target.value as DownloadExportOptions['zipCompression'],
                })
              }
              style={selectStyle}
            >
              <option value="deflate">Avec compression</option>
              <option value="store">Sans compression</option>
            </StyledSelect>
          </InactiveAction>
        )}
      </Row>
      <Row label="Nom de fichier">
        {(id) => (
          <StyledSelect
            id={id}
            data-testid="download-option-filename-strategy"
            value={options.filenameStrategy}
            onChange={(e) =>
              onChange({
                ...options,
                filenameStrategy: e.target.value as DownloadExportOptions['filenameStrategy'],
              })
            }
            style={selectStyle}
          >
            <option value="preserve">Nom actuel du fichier</option>
            <option value="slug">Titre de la scène</option>
          </StyledSelect>
        )}
      </Row>
    </div>
  )
}
