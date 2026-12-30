/**
 * « ? » de la barre du graphe : la feuille commune des raccourcis (`ShortcutsSheet`), comme le
 * « ? RACCOURCIS » de la barre d'état. Aucune liste à part : un geste s'ajoute à `GENERAL_SHORTCUTS`.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { theme } from '../../theme'
import { layer } from '../../theme/layers'
import {
  redesignFont,
  redesignHairline,
  redesignRadius,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import { graphToolbarChrome } from '../../theme/responsiveChrome'
import { useEscapeLayer } from '../../hooks/useEscapeLayer'
import { StatusPopoverHeader } from '../scene/shell/StatusBarPopover'
import { STATUS_POPOVER_SHADOW } from '../scene/shell/statusBarStyles'
import { ShortcutsSheet } from '../shared/ShortcutsSheet'
import type { GraphToolbarToolsRowProps } from './graphToolbarTypes'

const GRAPH_SHORTCUTS_POPOVER_ID = 'graph-shortcuts-popover'
const POPOVER_WIDTH_PX = 380
const WINDOW_MARGIN_PX = 9

export function GraphToolbarShortcutsButton({
  showShortcutsTooltip: open,
  setShowShortcutsTooltip: setOpen,
}: Pick<GraphToolbarToolsRowProps, 'showShortcutsTooltip' | 'setShowShortcutsTooltip'>) {
  const buttonRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLElement>(null)
  // Position fixe : la barre de vue défile sous 768 px et couperait un popover en position absolue.
  const [anchor, setAnchor] = useState<{ top: number; right: number } | null>(null)

  const place = useCallback(() => {
    const rect = buttonRef.current?.getBoundingClientRect()
    if (!rect) return
    const widest = window.innerWidth - POPOVER_WIDTH_PX - WINDOW_MARGIN_PX
    setAnchor({
      top: rect.bottom + 4,
      right: Math.max(WINDOW_MARGIN_PX, Math.min(window.innerWidth - rect.right, widest)),
    })
  }, [])

  useLayoutEffect(() => {
    if (open) place()
    else setAnchor(null)
  }, [open, place])

  const close = () => {
    setOpen(false)
    buttonRef.current?.focus()
  }
  useEscapeLayer(open, close)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (buttonRef.current?.contains(target) || popoverRef.current?.contains(target)) return
      setOpen(false)
    }
    const onScroll = (event: Event) => {
      if (popoverRef.current?.contains(event.target as Node)) return
      setOpen(false)
    }
    // Phase de capture : React Flow (d3-zoom) arrête la propagation des clics du graphe.
    document.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('scroll', onScroll, true)
    // Au téléphone, le clavier du champ de recherche redimensionne la fenêtre : replacer, ne pas fermer.
    window.addEventListener('resize', place)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', place)
    }
  }, [open, place, setOpen])

  return (
    <div style={{ position: 'relative' }}>
      <button
        ref={buttonRef}
        type="button"
        aria-label="Raccourcis du graphe"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? GRAPH_SHORTCUTS_POPOVER_ID : undefined}
        onClick={() => setOpen(!open)}
        style={{
          minWidth: graphToolbarChrome.touchMinPx,
          minHeight: graphToolbarChrome.touchMinPx,
          boxSizing: 'border-box',
          padding: 0,
          borderRadius: '50%',
          fontSize: '12.5px',
          border: 'none',
          backgroundColor: 'transparent',
          color: theme.text.secondary,
          cursor: 'pointer',
          fontWeight: 600,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        ?
      </button>
      {open && anchor && (
        <section
          ref={popoverRef}
          id={GRAPH_SHORTCUTS_POPOVER_ID}
          role="dialog"
          aria-label="Raccourcis"
          tabIndex={-1}
          className="dg-focus-panel"
          style={{
            position: 'fixed',
            top: anchor.top,
            right: anchor.right,
            width: POPOVER_WIDTH_PX,
            maxWidth: `calc(100vw - ${2 * WINDOW_MARGIN_PX}px)`,
            boxSizing: 'border-box',
            padding: '11px 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: 7,
            borderRadius: redesignRadius.frame,
            border: `1px solid ${redesignHairline.strong}`,
            background: redesignSurface.node,
            boxShadow: STATUS_POPOVER_SHADOW,
            fontFamily: redesignFont.sans,
            letterSpacing: 'normal',
            whiteSpace: 'normal',
            textAlign: 'left',
            color: redesignText.body,
            zIndex: layer.toolMenu,
          }}
        >
          <StatusPopoverHeader title="RACCOURCIS" onClose={close} />
          <ShortcutsSheet autoFocus />
        </section>
      )}
    </div>
  )
}
