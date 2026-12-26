/**
 * Suggestions d'un champ d'une ligne (story 18.7), en portail : la carte vit dans un canvas mis à
 * l'échelle, où une liste serait réduite et recouverte. Le champ garde le focus ; la liste le
 * suit à l'écran, déplacement et zoom du canvas compris.
 */
import { useLayoutEffect, useRef, useState, type RefObject, type SyntheticEvent } from 'react'
import { createPortal } from 'react-dom'
import {
  redesignAccent,
  redesignControl,
  redesignFont,
  redesignNodeShadow,
  redesignRadius,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import { layer } from '../../theme/layers'

const LIST_GAP_PX = 5
const LIST_WIDTH_PX = 240
const LIST_MAX_HEIGHT_PX = 220

// Un portail remonte ses événements React à la carte (sélection, recentrage) : ils s'arrêtent ici.
const stopEvent = (event: SyntheticEvent) => event.stopPropagation()

export function InSituSuggestionList({
  id,
  label,
  anchorRef,
  options,
  activeIndex,
  optionId,
  onTake,
}: {
  id: string
  label: string
  anchorRef: RefObject<HTMLElement>
  options: readonly string[]
  /** -1 : rien n'est présélectionné. */
  activeIndex: number
  /** Id de chaque option, que le champ annonce par `aria-activedescendant`. */
  optionId: (index: number) => string
  onTake: (option: string) => void
}) {
  const listRef = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ left: 0, top: 0 })

  useLayoutEffect(() => {
    let frame = 0
    const follow = () => {
      const anchor = anchorRef.current?.getBoundingClientRect()
      if (anchor) {
        const height = listRef.current?.offsetHeight ?? 0
        const below = anchor.bottom + LIST_GAP_PX
        const above = anchor.top - LIST_GAP_PX - height
        const top = below + height > window.innerHeight && above >= 0 ? above : below
        const left = Math.max(0, Math.min(anchor.left, window.innerWidth - LIST_WIDTH_PX))
        setPosition((previous) =>
          previous.left === left && previous.top === top ? previous : { left, top }
        )
      }
      frame = requestAnimationFrame(follow)
    }
    follow()
    return () => cancelAnimationFrame(frame)
  }, [anchorRef])

  useLayoutEffect(() => {
    if (activeIndex < 0) return
    listRef.current?.children[activeIndex]?.scrollIntoView?.({ block: 'nearest' })
  }, [activeIndex])

  return createPortal(
    <div
      ref={listRef}
      id={id}
      role="listbox"
      aria-label={label}
      // Le champ garde le focus : le perdre le fermerait avant le clic.
      onMouseDown={(event) => {
        event.preventDefault()
        event.stopPropagation()
      }}
      onClick={stopEvent}
      onDoubleClick={stopEvent}
      onContextMenu={stopEvent}
      style={{
        position: 'fixed',
        left: position.left,
        top: position.top,
        zIndex: layer.fieldMenu,
        width: LIST_WIDTH_PX,
        maxHeight: LIST_MAX_HEIGHT_PX,
        overflowY: 'auto',
        boxSizing: 'border-box',
        padding: 5,
        background: redesignSurface.panel,
        border: `1px solid ${redesignControl.border}`,
        borderRadius: redesignRadius.control,
        boxShadow: redesignNodeShadow,
        fontFamily: redesignFont.sans,
        fontSize: '13px',
        lineHeight: '20px',
        color: redesignText.body,
      }}
    >
      {options.map((option, index) => (
        <div
          key={option}
          id={optionId(index)}
          role="option"
          aria-selected={index === activeIndex}
          onClick={() => onTake(option)}
          style={{
            padding: '5px 9px',
            borderRadius: redesignRadius.control,
            background: index === activeIndex ? redesignAccent.selectedBg : 'transparent',
            color: index === activeIndex ? redesignText.strong : undefined,
            overflowWrap: 'break-word',
            cursor: 'pointer',
          }}
        >
          {option}
        </div>
      ))}
    </div>,
    document.body
  )
}
