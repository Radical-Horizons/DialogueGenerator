/**
 * Raison d'une action inactive (story 11.3, board `Comprendre`), seule façon de la dire dans l'app :
 * le contrôle reste atteignable au clavier (`aria-disabled`, jamais `disabled`), ne fait rien, et sa
 * raison s'affiche au survol, au focus, au clic ou au toucher. `reason` nul : contrôle inchangé.
 */
import {
  cloneElement,
  useCallback,
  useEffect,
  useId,
  useState,
  type AriaAttributes,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactElement,
  type ReactNode,
} from 'react'
import { useEscapeLayer } from '../../hooks/useEscapeLayer'
import { lastInteractionWasKeyboard } from '../../utils/inputModality'
import { FloatingNote } from './FloatingNote'
import { StyledSelect } from './StyledSelect'

interface ControlProps extends AriaAttributes {
  role?: string
  disabled?: boolean
  title?: string
  style?: CSSProperties
  onClick?: unknown
  onChange?: unknown
  onFocus?: (event: FocusEvent<HTMLElement>) => void
  onBlur?: (event: FocusEvent<HTMLElement>) => void
}

export function InactiveAction({
  reason,
  children,
}: {
  /** Pourquoi l'action est inactive ; `null` ou absent : elle est active. */
  reason: ReactNode
  /** Le contrôle lui-même, sans `disabled` : `reason` le ferme. */
  children: ReactElement<ControlProps>
}) {
  const descriptionId = useId()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const inactive = Boolean(reason)
  const hide = useCallback(() => setAnchor(null), [])
  const inMenu = children.props.role === 'menuitem'

  useEffect(() => {
    if (!inactive) hide()
  }, [inactive, hide])

  // Au doigt, un bouton ne prend pas toujours le focus : toucher ailleurs ferme la note.
  useEffect(() => {
    if (!anchor) return
    const onPointerDown = (event: globalThis.PointerEvent) => {
      if (!anchor.contains(event.target as Node | null)) hide()
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [anchor, hide])

  // Dans un menu, ÉCHAP ferme le menu. Note ouverte au survol seul : la touche va à ce qui a le focus.
  useEscapeLayer(Boolean(anchor) && !inMenu, () => {
    hide()
    return anchor === document.activeElement
  })

  const described = [children.props['aria-describedby'], descriptionId].filter(Boolean).join(' ')
  const isSelect = children.type === 'select' || children.type === StyledSelect
  const control = cloneElement(children as ReactElement<Record<string, unknown>>, {
    disabled: undefined,
    title: undefined,
    'aria-disabled': true,
    'data-inactive': '',
    'aria-describedby': described,
    onClick: (event: MouseEvent<HTMLElement>) => {
      // Une case contrôlée garde sa valeur d'elle-même : son `onChange` est fermé.
      if (!children.props.onChange) event.preventDefault()
      event.stopPropagation()
      setAnchor(event.currentTarget)
    },
    ...(children.props.onChange ? { onChange: () => undefined } : {}),
    onPointerEnter: (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType !== 'touch') setAnchor(event.currentTarget)
    },
    onPointerLeave: (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType !== 'touch' && event.currentTarget !== document.activeElement) hide()
    },
    onFocus: (event: FocusEvent<HTMLElement>) => {
      children.props.onFocus?.(event)
      if (lastInteractionWasKeyboard()) setAnchor(event.currentTarget)
    },
    onBlur: (event: FocusEvent<HTMLElement>) => {
      children.props.onBlur?.(event)
      hide()
    },
    // Une liste native s'ouvre au `mousedown` et change aux flèches : elle reste fermée.
    ...(isSelect
      ? {
          onMouseDown: (event: MouseEvent<HTMLElement>) => {
            event.preventDefault()
            event.currentTarget.focus()
          },
          onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
            if (event.key !== 'Tab') event.preventDefault()
          },
        }
      : {}),
  })
  // Même place dans l'arbre, actif ou non : le contrôle garde le focus quand sa raison change.
  return (
    <>
      {inactive ? control : children}
      {inactive && (
        <span id={descriptionId} hidden>
          {reason}
        </span>
      )}
      {inactive && anchor && (
        <FloatingNote anchor={anchor} beside={inMenu} testId="inactive-reason">
          {reason}
        </FloatingNote>
      )}
    </>
  )
}
