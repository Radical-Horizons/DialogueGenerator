/**
 * Cadre des fenêtres de templates : voile, titre, corps qui défile seul, pied. Un clic sur le voile
 * ferme ; le clavier est à l'appelant (`ModalFocusTrap`, ou la fiche de scène).
 */
import type { ReactNode } from 'react'
import { layer } from '../../theme/layers'
import {
  redesignBackdrop,
  redesignControl,
  redesignRadius,
  redesignSpacing,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import { settingsHairline } from '../settings/settingsStyles'
import { useTemplatesNarrow } from './TemplatesNarrowContext'

export function TemplateWindow({
  testId,
  title,
  maxWidth,
  onClose,
  action,
  footer,
  children,
}: {
  testId: string
  title: string
  maxWidth: number
  /** Absent : un travail est en cours, le voile ne ferme pas. */
  onClose?: () => void
  /** À droite du titre. */
  action?: ReactNode
  footer?: ReactNode
  children: ReactNode
}) {
  const isNarrow = useTemplatesNarrow()
  const side = isNarrow ? redesignSpacing.md : redesignSpacing.lg
  return (
    <div
      data-testid={testId}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: layer.modal,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        boxSizing: 'border-box',
        padding: isNarrow ? redesignSpacing.sm : redesignSpacing.lg,
        backgroundColor: redesignBackdrop.a70,
      }}
    >
      <div
        onClick={(event) => event.stopPropagation()}
        style={{
          display: 'flex',
          flexDirection: 'column',
          width: '100%',
          maxWidth,
          maxHeight: '100%',
          boxSizing: 'border-box',
          overflow: 'hidden',
          border: `1px solid ${redesignControl.border}`,
          borderRadius: redesignRadius.frame,
          backgroundColor: redesignSurface.panel,
          color: redesignText.body,
          fontSize: '13px',
        }}
      >
        <div
          style={{
            flex: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: redesignSpacing.md,
            padding: `${redesignSpacing.md}px ${side}px`,
            borderBottom: settingsHairline,
          }}
        >
          <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 600, color: redesignText.strong }}>{title}</h2>
          {action}
        </div>
        <div style={{ flex: '1 1 auto', minHeight: 0, overflowY: 'auto', padding: `${redesignSpacing.lg}px ${side}px` }}>
          {children}
        </div>
        {footer && (
          <div
            style={{
              flex: 'none',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: redesignSpacing.sm,
              padding: `${redesignSpacing.md}px ${side}px`,
              borderTop: settingsHairline,
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}
