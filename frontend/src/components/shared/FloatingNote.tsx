/**
 * Note posée à côté d'un contrôle (story 11.3) : raison d'une action inactive, nom d'un bouton sans
 * texte. Portail et position fixe : ni un menu, ni un tiroir qui défile ne la coupe. Elle ne reçoit pas
 * le pointeur : rien de ce qu'elle couvre n'est bloqué.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { layer } from '../../theme/layers'
import { redesignFont, redesignHairline, redesignShadow, redesignSurface, redesignText } from '../../theme/redesignTokens'

const NOTE_WIDTH_PX = 262
const NOTE_GAP_PX = 7
const MARGIN_PX = 9

interface Size {
  width: number
  height: number
}

/** À côté d'une entrée de menu, sous tout autre contrôle ; toujours dans la fenêtre. */
function notePosition(anchor: DOMRect, { width, height }: Size, beside: boolean): { left: number; top: number } {
  const maxLeft = window.innerWidth - width - MARGIN_PX
  const maxTop = window.innerHeight - height - MARGIN_PX
  if (beside) {
    const top = Math.max(MARGIN_PX, Math.min(anchor.top, maxTop))
    const left = anchor.left - NOTE_GAP_PX - width
    if (left >= MARGIN_PX) return { left, top }
    const right = anchor.right + NOTE_GAP_PX
    if (right <= maxLeft) return { left: right, top }
  }
  const below = anchor.bottom + NOTE_GAP_PX
  return {
    left: Math.max(MARGIN_PX, Math.min(anchor.left, maxLeft)),
    top: below <= maxTop ? below : Math.max(MARGIN_PX, anchor.top - NOTE_GAP_PX - height),
  }
}

export function FloatingNote({
  anchor,
  beside = false,
  compact = false,
  testId,
  children,
}: {
  anchor: HTMLElement
  beside?: boolean
  /** À la largeur du texte, pour un nom de quelques mots. */
  compact?: boolean
  testId: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null)
  useLayoutEffect(() => {
    const place = () => {
      const size = { width: ref.current?.offsetWidth || NOTE_WIDTH_PX, height: ref.current?.offsetHeight ?? 0 }
      setPosition(notePosition(anchor.getBoundingClientRect(), size, beside))
    }
    place()
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [anchor, beside, children])
  return createPortal(
    <div
      ref={ref}
      role="note"
      data-testid={testId}
      style={{
        position: 'fixed',
        left: position?.left ?? 0,
        top: position?.top ?? 0,
        visibility: position ? 'visible' : 'hidden',
        zIndex: layer.reason,
        width: compact ? 'max-content' : NOTE_WIDTH_PX,
        maxWidth: compact ? NOTE_WIDTH_PX : `calc(100vw - ${2 * MARGIN_PX}px)`,
        boxSizing: 'border-box',
        padding: compact ? '5px 9px' : '9px 11px',
        border: `1px solid ${redesignHairline.chip}`,
        borderRadius: 8,
        background: redesignSurface.nodeHeader,
        boxShadow: `0 4px 12px ${redesignShadow.a25}`,
        color: redesignText.body,
        fontFamily: redesignFont.sans,
        fontSize: compact ? '12px' : '13px',
        lineHeight: 1.5,
        textAlign: 'left',
        whiteSpace: 'normal',
        pointerEvents: 'none',
      }}
    >
      {children}
    </div>,
    document.body,
  )
}
