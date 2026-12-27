/**
 * Cadre des tiroirs de droite de la scène (Contexte, Lot, Discussion, Demander, Versions) : entre
 * l'en-tête et la barre d'état, jamais plus large que l'écran. Le clavier vient de `useModalDrawer`,
 * appelé par chaque tiroir sur `panelRef` ; l'en-tête reste propre à chacun.
 */
import type { ReactNode, RefObject } from 'react'
import { redesignFont, redesignHairline, redesignSurface, redesignText } from '../../../theme/redesignTokens'
import { layer } from '../../../theme/layers'
import { CONTEXT_DRAWER_WIDTH, DRAWER_SHADOW } from './contextDrawerStyles'

export interface DrawerFrameProps {
  panelRef: RefObject<HTMLElement>
  id: string
  label: string
  testId: string
  width?: number
  children: ReactNode
  /** Attributs `data-*` posés sur le cadre (`data-phase` du Lot). */
  [data: `data-${string}`]: string | undefined
}

export function DrawerFrame({
  panelRef,
  id,
  label,
  testId,
  width = CONTEXT_DRAWER_WIDTH,
  children,
  ...data
}: DrawerFrameProps) {
  return (
    <aside
      {...data}
      ref={panelRef}
      id={id}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      aria-keyshortcuts="Escape"
      tabIndex={-1}
      data-testid={testId}
      className="dg-focus-panel"
      style={{
        position: 'fixed',
        top: 48,
        right: 0,
        bottom: 28,
        width,
        maxWidth: '100vw',
        zIndex: layer.drawer,
        boxSizing: 'border-box',
        background: redesignSurface.node,
        borderLeft: `1px solid ${redesignHairline.strong}`,
        boxShadow: DRAWER_SHADOW,
        display: 'flex',
        flexDirection: 'column',
        color: redesignText.body,
        fontFamily: redesignFont.sans,
      }}
    >
      {children}
    </aside>
  )
}
