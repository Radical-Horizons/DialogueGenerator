/**
 * Composant de dialogue de confirmation réutilisable. ÉCHAP annule, TAB reste dedans, et le focus
 * revient à l'élément qui avait ouvert la confirmation.
 */
import { useId } from 'react'
import { theme } from '../../theme'
import {
  redesignBackdrop,
  redesignHairline,
  redesignRadius,
  redesignSpacing,
  redesignText,
} from '../../theme/redesignTokens'
import { layer } from '../../theme/layers'
import { ModalFocusTrap } from './ModalFocusTrap'

export interface ConfirmDialogProps {
  isOpen: boolean
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  onConfirm: () => void
  onCancel: () => void
  variant?: 'danger' | 'warning' | 'info'
  /** Bouton qui reçoit le focus à l'ouverture. */
  initialFocus?: 'cancel' | 'confirm'
  /** Échec de l'action confirmée, affiché dans le dialogue sous le message. */
  error?: string | null
  /** `data-testid` de ce message d'échec. */
  errorTestId?: string
  /** Action confirmée en cours : le bouton ne se clique pas deux fois. */
  confirmDisabled?: boolean
}

export function ConfirmDialog({
  isOpen,
  title,
  message,
  confirmLabel = 'Confirmer',
  cancelLabel = 'Annuler',
  onConfirm,
  onCancel,
  variant = 'warning',
  initialFocus,
  error = null,
  errorTestId = 'confirm-dialog-error',
  confirmDisabled = false,
}: ConfirmDialogProps) {
  const messageId = useId()

  if (!isOpen) return null

  const buttonBase: React.CSSProperties = {
    height: 32,
    padding: `0 ${redesignSpacing.md}px`,
    borderRadius: `${redesignRadius.control}px`,
    fontSize: '13px',
    whiteSpace: 'nowrap',
  }

  return (
    <ModalFocusTrap onClose={onCancel}>
      <div
        data-testid="confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        aria-describedby={messageId}
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: redesignBackdrop.a50,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: layer.dialog,
        }}
        onClick={onCancel}
      >
        <div
          style={{
            backgroundColor: theme.background.elevated,
            border: `1px solid ${redesignHairline.strong}`,
            borderRadius: `${redesignRadius.frame}px`,
            padding: `${redesignSpacing.lg}px`,
            maxWidth: '500px',
            width: '90%',
            boxSizing: 'border-box',
            boxShadow: theme.shadow.card,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <h2
            style={{
              margin: `0 0 ${redesignSpacing.sm}px`,
              fontSize: '15px',
              fontWeight: 600,
              color: redesignText.strong,
            }}
          >
            {title}
          </h2>
          <p
            id={messageId}
            style={{
              margin: `0 0 ${redesignSpacing.lg}px`,
              fontSize: '13px',
              lineHeight: 1.6,
              color: redesignText.body,
            }}
          >
            {message}
          </p>
          {error && (
            <p
              role="alert"
              data-testid={errorTestId}
              style={{
                margin: `-${redesignSpacing.sm}px 0 ${redesignSpacing.lg}px`,
                fontSize: '13px',
                color: theme.state.error.color,
              }}
            >
              {error}
            </p>
          )}
          <div style={{ display: 'flex', gap: `${redesignSpacing.sm}px`, justifyContent: 'flex-end' }}>
            <button
              type="button"
              data-testid="confirm-dialog-cancel"
              autoFocus={initialFocus === 'cancel'}
              onClick={onCancel}
              style={{
                ...buttonBase,
                color: redesignText.body,
              }}
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              data-testid="confirm-dialog-confirm"
              autoFocus={initialFocus === 'confirm'}
              onClick={onConfirm}
              disabled={confirmDisabled}
              aria-busy={confirmDisabled || undefined}
              className={variant === 'danger' ? 'dg-btn-danger' : 'dg-btn-primary'}
              style={buttonBase}
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </ModalFocusTrap>
  )
}
