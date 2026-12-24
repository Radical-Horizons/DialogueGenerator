/**
 * Modale ouverte depuis le tiroir Contexte (prompt complet, règles de contexte) : par-dessus
 * l'enveloppe, ÉCHAP la ferme sans fermer le tiroir, TAB reste dedans, le focus revient au
 * bouton d'ouverture.
 */
import { useId, useRef, type ReactNode } from 'react'
import {
  redesignBackdrop,
  redesignFont,
  redesignHairline,
  redesignRadius,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import { STATUS_POPOVER_SHADOW } from './statusBarStyles'
import { drawerLinkStyle } from './contextDrawerStyles'
import { useModalDrawer } from './useModalDrawer'

/** Élément qui a le focus au premier rendu : le bouton qui vient d'ouvrir la modale. */
function useOpenerRef() {
  const openerRef = useRef<HTMLElement | null>(null)
  if (openerRef.current === null && typeof document !== 'undefined') {
    openerRef.current = document.activeElement as HTMLElement | null
  }
  return openerRef
}

/**
 * Piège de focus d'une modale existante (optimisation) ouverte depuis le tiroir : la monter
 * seulement quand la modale est ouverte.
 */
export function SceneModalFocusTrap({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const panelRef = useRef<HTMLDivElement>(null)
  const openerRef = useOpenerRef()
  useModalDrawer({ panelRef, onClose, returnFocusRef: openerRef })
  return (
    <div ref={panelRef} style={{ display: 'contents' }}>
      {children}
    </div>
  )
}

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
  const openerRef = useOpenerRef()
  useModalDrawer({ panelRef, onClose, returnFocusRef: openerRef })

  return (
    <div
      className="nokey"
      onKeyDown={(event) => {
        // Les raccourcis du graphe viseraient la carte sélectionnée derrière la fenêtre.
        if (event.key !== 'Escape') event.stopPropagation()
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 12000,
        background: redesignBackdrop.a55,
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
