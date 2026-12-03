/**
 * Modale ouverte depuis le tiroir Contexte (prompt complet, règles de contexte) : par-dessus
 * l'enveloppe, ÉCHAP la ferme sans fermer le tiroir, le focus revient au lien d'ouverture.
 */
import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import {
  redesignFont,
  redesignHairline,
  redesignRadius,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import { STATUS_POPOVER_SHADOW } from './statusBarStyles'
import { drawerLinkStyle } from './contextDrawerStyles'

export function SceneDrawerModal({
  title,
  onClose,
  children,
  testId,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  testId?: string
}) {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useLayoutEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    panelRef.current?.focus()
    return () => {
      if (opener?.isConnected) opener.focus()
    }
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      onCloseRef.current()
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [])

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 12000,
        background: 'rgba(0, 0, 0, 0.55)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCloseRef.current()
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-testid={testId}
        style={{
          width: 'min(760px, calc(100vw - 40px))',
          maxHeight: 'calc(100vh - 68px)',
          display: 'flex',
          flexDirection: 'column',
          boxSizing: 'border-box',
          background: redesignSurface.node,
          border: `1px solid ${redesignHairline.strong}`,
          borderRadius: redesignRadius.node,
          boxShadow: STATUS_POPOVER_SHADOW,
          outline: 'none',
        }}
      >
        <div
          style={{
            flex: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '14px 20px',
            borderBottom: `1px solid ${redesignHairline.standard}`,
          }}
        >
          <h2
            id={titleId}
            style={{
              margin: 0,
              fontFamily: redesignFont.mono,
              fontSize: '10px',
              fontWeight: 400,
              letterSpacing: '0.12em',
              color: redesignText.secondary,
            }}
          >
            {title}
          </h2>
          <button
            type="button"
            onClick={() => onCloseRef.current()}
            aria-label="Fermer"
            style={{ ...drawerLinkStyle, fontFamily: redesignFont.mono, fontSize: '10px', letterSpacing: '0.06em' }}
          >
            ÉCHAP ×
          </button>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '14px 20px' }}>{children}</div>
      </div>
    </div>
  )
}
