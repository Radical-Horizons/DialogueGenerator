/**
 * Bouton de la barre d'état d'une scène et son popover ancré au-dessus (board `Problemes`) :
 * ouverture pilotée par la barre (un seul ouvert à la fois), ÉCHAP sans propager, clic
 * dehors ou second clic pour fermer ; le focus revient au bouton.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  redesignFont,
  redesignHairline,
  redesignRadius,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import { layer } from '../../../theme/layers'
import { STATUS_POPOVER_SHADOW, popoverLinkStyle, statusBarButtonStyle } from './statusBarStyles'
import { SCENE_TOUCH_TARGET_PX } from './binderStyles'

export interface StatusBarPopoverProps {
  id: string
  /** Nom accessible du `role="dialog"`. */
  label: string
  open: boolean
  onToggle: () => void
  onClose: () => void
  buttonContent: ReactNode
  buttonColor?: string
  buttonTestId?: string
  /** Nom accessible quand le contenu du bouton est réduit (barre d'état étroite). */
  buttonLabel?: string
  /** Popover aligné sur le bord gauche du bouton (défaut) ou sur son bord droit. */
  align?: 'left' | 'right'
  width: number
  /**
   * Barre d'état réduite (< 768 px) : popover fixé au-dessus de la barre de 28 px, à 9 px des
   * deux bords, sans pointe — ancré au bouton il sortirait d'une fenêtre de 375 px.
   */
  compact?: boolean
  /**
   * Barre réduite : le bouton cède de la largeur (libellé en points de suspension, jamais sous
   * 44 px) pour que « ? » tienne dans 375 px (story 20.18 lot A). Le libellé passe par
   * `ShrinkableLabel`.
   */
  shrinkable?: boolean
  children: ReactNode
}

/** Libellé qui se coupe en points de suspension dans un bouton `shrinkable`. */
export function ShrinkableLabel({ children }: { children: ReactNode }) {
  return <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{children}</span>
}

export function StatusBarPopover({
  id,
  label,
  open,
  onToggle,
  onClose,
  buttonContent,
  buttonColor,
  buttonTestId,
  buttonLabel,
  align = 'left',
  width,
  compact = false,
  shrinkable = false,
  children,
}: StatusBarPopoverProps) {
  const shrink = compact && shrinkable
  const buttonRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLElement>(null)
  const [buttonWidth, setButtonWidth] = useState(0)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  const wasOpen = useRef(open)
  // Clic dehors : le focus reste où l'auteur a cliqué (le canevas garde ses touches).
  const closedFromOutside = useRef(false)
  useLayoutEffect(() => {
    if (open) {
      closedFromOutside.current = false
      setButtonWidth(buttonRef.current?.offsetWidth ?? 0)
      popoverRef.current?.focus()
    } else if (wasOpen.current && !closedFromOutside.current) {
      // Fermé depuis l'intérieur (choix d'un modèle, « aller à »…) : le focus parti avec le
      // popover revient au bouton plutôt qu'au document.
      const active = document.activeElement
      if (!active || active === document.body) buttonRef.current?.focus()
    }
    wasOpen.current = open
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      onCloseRef.current()
      buttonRef.current?.focus()
    }
    // Phase de capture : React Flow (d3-zoom) arrête la propagation des clics du graphe.
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node
      if (buttonRef.current?.contains(target) || popoverRef.current?.contains(target)) return
      closedFromOutside.current = true
      onCloseRef.current()
    }
    document.addEventListener('keydown', onKeyDown, true)
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      document.removeEventListener('pointerdown', onPointerDown, true)
    }
  }, [open])

  const handleClick = () => {
    if (open) buttonRef.current?.focus()
    onToggle()
  }

  // Pointe du popover sur le milieu du bouton.
  const caretOffset = Math.max(9, buttonWidth / 2 - 5)

  return (
    <span
      style={{
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        ...(shrink ? { minWidth: SCENE_TOUCH_TARGET_PX, flex: '0 1 auto' } : {}),
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        data-testid={buttonTestId}
        aria-label={buttonLabel}
        aria-expanded={open}
        aria-controls={id}
        onClick={handleClick}
        style={{
          ...statusBarButtonStyle,
          // Au téléphone, la barre fait 44 px et le bouton la prend toute (story 20.18 lot A).
          height: compact ? SCENE_TOUCH_TARGET_PX : 20,
          minWidth: compact ? SCENE_TOUCH_TARGET_PX : undefined,
          justifyContent: 'center',
          display: 'flex',
          alignItems: 'center',
          gap: 7,
          margin: '0 -9px',
          padding: '0 9px',
          borderRadius: redesignRadius.control,
          background: open ? redesignSurface.nodeHeader : 'transparent',
          color: buttonColor ?? redesignText.muted,
          whiteSpace: 'nowrap',
          ...(shrink ? { flex: '0 1 auto', minWidth: 0, overflow: 'hidden' } : {}),
        }}
      >
        {buttonContent}
      </button>
      {open && (
        <section
          ref={popoverRef}
          id={id}
          role="dialog"
          aria-label={label}
          tabIndex={-1}
          className="dg-focus-panel"
          style={{
            ...(compact
              ? { position: 'fixed' as const, bottom: SCENE_TOUCH_TARGET_PX + 9, left: 9, right: 9, maxWidth: width }
              : {
                  position: 'absolute' as const,
                  bottom: 'calc(100% + 13px)',
                  [align === 'left' ? 'left' : 'right']: -9,
                  width,
                  maxWidth: 'calc(100vw - 18px)',
                }),
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
            borderRadius: redesignRadius.frame,
            border: `1px solid ${redesignHairline.strong}`,
            background: redesignSurface.node,
            boxShadow: STATUS_POPOVER_SHADOW,
            fontFamily: redesignFont.sans,
            letterSpacing: 'normal',
            whiteSpace: 'normal',
            textAlign: 'left',
            color: redesignText.body,
            zIndex: layer.popover,
          }}
        >
          {!compact && <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              [align === 'left' ? 'left' : 'right']: caretOffset,
              bottom: -6,
              width: 10,
              height: 10,
              background: redesignSurface.node,
              borderRight: `1px solid ${redesignHairline.strong}`,
              borderBottom: `1px solid ${redesignHairline.strong}`,
              transform: 'rotate(45deg)',
            }}
          />}
          {children}
        </section>
      )}
    </span>
  )
}

/** En-tête mono d'un popover : titre à gauche, « ÉCHAP » à droite (ferme). */
export function StatusPopoverHeader({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        fontFamily: redesignFont.mono,
        fontSize: '10px',
        letterSpacing: '0.12em',
        color: redesignText.secondary,
      }}
    >
      <span>{title}</span>
      <button
        type="button"
        onClick={onClose}
        style={{
          ...popoverLinkStyle,
          fontFamily: redesignFont.mono,
          fontSize: '10px',
          letterSpacing: '0.06em',
          color: redesignText.muted,
        }}
      >
        ÉCHAP
      </button>
    </div>
  )
}
