/**
 * Classeur en tiroir sous 1024 px (story 20.5, lot D ; README § 11 et § 12) : panneau par-dessus
 * la scène avec voile. ÉCHAP ou clic sur le voile ferment ; le focus entre dans le tiroir à
 * l'ouverture, y reste tant qu'il est ouvert et revient au bouton « Classeur » à la fermeture.
 */
import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'
import { redesignHairline, redesignSurface } from '../../../theme/redesignTokens'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

function focusableIn(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE))
}

export interface SceneBinderDrawerProps {
  onClose: () => void
  /** Bouton qui a ouvert le tiroir : il reprend le focus à la fermeture. */
  returnFocusRef: RefObject<HTMLElement>
  children: ReactNode
}

export function SceneBinderDrawer({ onClose, returnFocusRef, children }: SceneBinderDrawerProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useLayoutEffect(() => {
    const panel = panelRef.current
    if (panel) (focusableIn(panel)[0] ?? panel).focus()
    const returnTo = returnFocusRef.current
    return () => {
      // Le panneau est déjà retiré : le focus parti avec lui revient au bouton.
      const active = document.activeElement
      if (!active || active === document.body || !active.isConnected || panel?.contains(active)) {
        returnTo?.focus()
      }
    }
  }, [returnFocusRef])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const panel = panelRef.current
      if (!panel) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const items = focusableIn(panel)
      if (items.length === 0) {
        event.preventDefault()
        panel.focus()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement as HTMLElement | null
      const inside = active ? panel.contains(active) : false
      if (event.shiftKey && (!inside || active === first || active === panel)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (!inside || active === last)) {
        event.preventDefault()
        first.focus()
      }
    }
    // Capture : ÉCHAP ne doit pas atteindre le graphe sous le voile.
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [])

  return (
    <div data-testid="scene-binder-drawer" style={{ position: 'fixed', inset: 0, zIndex: 900 }}>
      <div
        data-testid="scene-binder-scrim"
        aria-hidden="true"
        onClick={() => onCloseRef.current()}
        style={{ position: 'absolute', inset: 0, background: 'rgba(0, 0, 0, 0.55)' }}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Classeur"
        aria-keyshortcuts="Escape"
        tabIndex={-1}
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: 0,
          width: 'min(300px, calc(100vw - 48px))',
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          background: redesignSurface.base,
          borderRight: `1px solid ${redesignHairline.strong}`,
          outline: 'none',
        }}
      >
        {children}
      </div>
    </div>
  )
}
