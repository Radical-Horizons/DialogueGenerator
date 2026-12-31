/** Fenêtre « Partager » : ouvrir la scène aux invités. L'équipe, elle, voit déjà toutes les scènes. */
import { useEffect } from 'react'

import { theme } from '../../theme'
import { redesignBackdrop, redesignShadow } from '../../theme/redesignTokens'
import { layer } from '../../theme/layers'
import { GuestVisibilityField } from './GuestVisibilityField'

export interface DialogueSharingModalProps {
  documentId: string
  open: boolean
  onClose: () => void
}

export function DialogueSharingModal({
  documentId,
  open,
  onClose,
}: DialogueSharingModalProps) {
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="dialogue-sharing-title"
      data-testid="dialogue-sharing-modal"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: layer.popover,
        backgroundColor: redesignBackdrop.a45,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        style={{
          width: 'min(420px, 100%)',
          backgroundColor: theme.background.secondary,
          color: theme.text.primary,
          borderRadius: 8,
          padding: '1.25rem',
          boxShadow: `0 8px 24px ${redesignShadow.a25}`,
          border: `1px solid ${theme.border.primary}`,
        }}
      >
        <h2 id="dialogue-sharing-title" style={{ marginTop: 0, fontSize: '1.1rem' }}>
          Partager
        </h2>
        <GuestVisibilityField documentId={documentId} />

        <div style={{ marginTop: '1.25rem', textAlign: 'right' }}>
          <button
            type="button"
            onClick={onClose}
            data-testid="dialogue-sharing-close"
            style={{
              padding: '0.45rem 0.9rem',
              borderRadius: 4,
              border: `1px solid ${theme.button.default.border}`,
              backgroundColor: theme.button.default.background,
              color: theme.button.default.color,
              cursor: 'pointer',
            }}
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  )
}
