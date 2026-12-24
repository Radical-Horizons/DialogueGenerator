import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { theme } from '../../theme'
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import { redesignBackdrop, redesignShadow } from '../../theme/redesignTokens'

const DRAWER_Z_BACKDROP = 200
const DRAWER_Z_PANEL = 210

export type NarrowOverlayDrawerProps = {
  open: boolean
  titleId: string
  title: string
  closeLabel: string
  onClose: () => void
  children: ReactNode
}

/**
 * Tiroir de droite pour les écrans étroits (FR120).
 * Fermeture : bouton explicite, ÉCHAP, clic en dehors du panneau.
 */
export function NarrowOverlayDrawer({
  open,
  titleId,
  title,
  closeLabel,
  onClose,
  children,
}: NarrowOverlayDrawerProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null)

  useLayoutEffect(() => {
    if (!open) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [open])

  useLayoutEffect(() => {
    if (!open) return
    closeButtonRef.current?.focus({ preventScroll: true })
  }, [open])

  useEffect(() => {
    if (!open) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [open, onClose])

  if (!open || typeof document === 'undefined') {
    return null
  }

  return createPortal(
    <>
      <div
        data-testid="narrow-drawer-backdrop"
        role="presentation"
        aria-hidden="true"
        onClick={onClose}
        style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: redesignBackdrop.a48,
          zIndex: DRAWER_Z_BACKDROP,
        }}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="narrow-drawer-right"
        style={{
          position: 'fixed',
          top: 0,
          bottom: 0,
          right: 0,
          width: 'min(100vw, 420px)',
          maxWidth: '100%',
          backgroundColor: theme.background.secondary,
          zIndex: DRAWER_Z_PANEL,
          display: 'flex',
          flexDirection: 'column',
          boxShadow: `-4px 0 24px ${redesignShadow.a35}`,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            padding: '0.75rem 0.75rem',
            borderBottom: `1px solid ${theme.border.primary}`,
            backgroundColor: theme.background.panelHeader,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.5rem',
            flexShrink: 0,
          }}
        >
          <h2
            id={titleId}
            style={{
              fontSize: '1rem',
              fontWeight: 700,
              color: theme.text.primary,
              margin: 0,
              flex: 1,
              minWidth: 0,
            }}
          >
            {title}
          </h2>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            style={{
              flexShrink: 0,
              minHeight: TOUCH_TARGET_MIN_PX,
              minWidth: TOUCH_TARGET_MIN_PX,
              padding: '0 0.75rem',
              borderRadius: 8,
              border: `1px solid ${theme.border.primary}`,
              backgroundColor: theme.button.default.background,
              color: theme.button.default.color,
              cursor: 'pointer',
              fontWeight: 600,
              fontSize: '0.85rem',
            }}
          >
            Fermer
          </button>
        </div>
        <div
          data-testid="narrow-drawer-scroll-slot"
          style={{
            flex: 1,
            minHeight: 0,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {children}
        </div>
      </div>
    </>,
    document.body
  )
}
