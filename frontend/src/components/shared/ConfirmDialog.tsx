/**
 * Composant de dialogue de confirmation réutilisable.
 */
import { useEffect, useId, useRef, useState } from 'react'
import { theme } from '../../theme'
import {
  redesignBackdrop,
  redesignHairline,
  redesignRadius,
  redesignSpacing,
  redesignText,
} from '../../theme/redesignTokens'

export interface ConfirmDialogProps {
  isOpen: boolean
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  onConfirm: () => void
  onCancel: () => void
  variant?: 'danger' | 'warning' | 'info'
  /** ÉCHAP annule, et le focus revient à l'élément qui avait ouvert la confirmation. */
  closeOnEscape?: boolean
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
  closeOnEscape = false,
  initialFocus,
  error = null,
  errorTestId = 'confirm-dialog-error',
  confirmDisabled = false,
}: ConfirmDialogProps) {
  const onCancelRef = useRef(onCancel)
  onCancelRef.current = onCancel
  const messageId = useId()
  // L'élément qui ouvre se lit au rendu : à la validation, `autoFocus` a déjà déplacé le focus.
  const [opener, setOpener] = useState<HTMLElement | null>(() => (isOpen ? focusedElement() : null))
  const [wasOpen, setWasOpen] = useState(isOpen)
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen)
    setOpener(isOpen ? focusedElement() : null)
  }
  useEffect(() => {
    if (!isOpen || !closeOnEscape) return
    const previous = opener
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      onCancelRef.current()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      if (previous?.isConnected) previous.focus()
    }
  }, [isOpen, closeOnEscape, opener])

  if (!isOpen) return null

  // La confirmation est l'unique bouton plein du dialogue ; seule une action destructive
  // change sa teinte.
  const isDanger = variant === 'danger'
  const confirmBg = isDanger ? theme.state.error.border : theme.button.primary.background

  const buttonBase: React.CSSProperties = {
    height: 32,
    padding: `0 ${redesignSpacing.md}px`,
    borderRadius: `${redesignRadius.control}px`,
    fontSize: '13px',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  }

  return (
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
        zIndex: 10001,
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
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = redesignHairline.rowHover
              e.currentTarget.style.borderColor = theme.button.default.hover.border
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent'
              e.currentTarget.style.borderColor = theme.button.default.border
            }}
            style={{
              ...buttonBase,
              border: `1px solid ${theme.button.default.border}`,
              backgroundColor: 'transparent',
              color: redesignText.body,
              fontWeight: 500,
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
            onMouseEnter={(e) => {
              if (!isDanger) e.currentTarget.style.backgroundColor = theme.button.primary.hover.background
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = confirmBg
            }}
            style={{
              ...buttonBase,
              border: `1px solid ${confirmBg}`,
              backgroundColor: confirmBg,
              color: theme.button.primary.color,
              fontWeight: 600,
            }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

function focusedElement(): HTMLElement | null {
  return document.activeElement instanceof HTMLElement ? document.activeElement : null
}
