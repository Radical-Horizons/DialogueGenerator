/**
 * Socle des popovers de mécaniques (story 20.9, board `Graphe`) : réponse (lot A) et réplique
 * (lot B). 380 px, ancré sous le bouton qui l'a ouvert (au-dessus si la place manque), borné à la
 * fenêtre, hors du zoom du canvas (portail dans `body`) ; titre mono, « ÉCHAP », contenu, pied mono.
 *
 * ÉCHAP (même dans un champ, sauf pour fermer une liste de suggestions) ou « ÉCHAP » ferment et
 * rendent le focus au bouton d'origine ; un clic dehors ferme en laissant le focus où l'auteur a
 * cliqué. TAB boucle dans le popover, qui reprend le focus si le contrôle focalisé disparaît.
 */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type SyntheticEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { redesignFont, redesignNodeBorder, redesignRadius, redesignShadow, redesignSurface, redesignText } from '../../../theme/redesignTokens'
import { layer } from '../../../theme/layers'
import { isStoreUndoField, isStoreUndoShortcut, STORE_UNDO_ATTRIBUTE } from '../../../hooks/useKeyboardShortcuts'
import { focusableIn, keepFocusInside } from '../../../utils/keepFocusInside'
import { useFieldHelp } from '../../help/useFieldHelp'
import type { HelpTermId } from '../../../utils/helpTerms'
import { mechanicsLabelStyle, mechanicsLinkButtonStyle } from './mechanicChipsModel'

export const MECHANICS_POPOVER_WIDTH_PX = 380
const ANCHOR_GAP_PX = 9
const VIEWPORT_MARGIN_PX = 12
/** Le popover commence un peu à gauche de son bouton (board `Graphe`). */
const ANCHOR_LEFT_SHIFT_PX = 40

const monoValue: CSSProperties = { fontFamily: redesignFont.mono, fontSize: '11px', color: redesignText.body }

/** Une rangée : résumé et « modifier » ou « + ajouter », qui déplie l'éditeur (valeur dans le store). */
export function MechanicsRow({
  label,
  summary,
  mono,
  open,
  empty,
  help = null,
  onToggle,
  children,
}: {
  label: string
  summary: string
  mono: boolean
  open: boolean
  empty: boolean
  /** « ? » à côté du libellé, définition sous la rangée. */
  help?: HelpTermId | null
  onToggle: () => void
  children?: ReactNode
}) {
  const { button, note } = useFieldHelp(help)
  return (
    <>
      <span style={mechanicsLabelStyle}>
        {label}
        {button}
      </span>
      <span
        style={{
          ...(mono && !empty ? monoValue : { color: redesignText.body }),
          minWidth: 0,
          overflowWrap: 'anywhere',
        }}
      >
        {summary}
      </span>
      <button
        type="button"
        aria-expanded={open}
        aria-label={`${open ? 'Replier' : empty ? 'Ajouter' : 'Modifier'} : ${label}`}
        onClick={onToggle}
        style={mechanicsLinkButtonStyle}
      >
        {open ? 'replier' : empty ? '+ ajouter' : 'modifier'}
      </button>
      {note && <div style={{ gridColumn: '1 / -1', minWidth: 0 }}>{note}</div>}
      {open && (
        <div {...{ [STORE_UNDO_ATTRIBUTE]: '' }} style={{ gridColumn: '1 / -1', minWidth: 0 }}>
          {children}
        </div>
      )}
    </>
  )
}

// Le popover vit dans un portail : ses événements React remonteraient à la carte ou au bloc du
// Script (sélection, « suivre la réponse », menu, déplacement au clavier). Ils s'arrêtent ici ;
// pas `mousedown` : les listes de suggestions se ferment sur celui du document.
const stopEvent = (event: SyntheticEvent) => event.stopPropagation()

/** TAB et MAJ+TAB bouclent du dernier contrôle au premier, et inversement. */
function trapTab(event: ReactKeyboardEvent<HTMLElement>): void {
  if (event.key !== 'Tab' || event.ctrlKey || event.altKey || event.metaKey) return
  const section = event.currentTarget
  const controls = focusableIn(section)
  if (controls.length === 0) {
    event.preventDefault()
    return
  }
  const first = controls[0]
  const last = controls[controls.length - 1]
  const active = document.activeElement
  if (event.shiftKey && (active === first || active === section)) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && active === last) {
    event.preventDefault()
    first.focus()
  }
}

// CTRL+Z dans un champ dont la valeur vit dans le store (`data-store-undo`) : l'undo du store,
// servi par le raccourci global. Un champ sans l'attribut (saisie incomplète hors du store) garde
// son CTRL+Z. Toute autre touche reste au popover.
const onPopoverKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
  trapTab(event)
  if (isStoreUndoShortcut(event) && isStoreUndoField(event.target)) return
  event.stopPropagation()
}

/** Un champ du popover montre sa liste de suggestions : ÉCHAP la ferme, pas le popover. */
function suggestionListOpen(section: HTMLElement | null): boolean {
  const active = document.activeElement
  if (!section || !(active instanceof HTMLElement) || !section.contains(active)) return false
  if (active.getAttribute('aria-expanded') !== 'true') return false
  const list = active.getAttribute('aria-controls')
  return list !== null && document.getElementById(list) !== null
}

export function AnchoredMechanicsPopover({
  label,
  testId,
  title,
  footer,
  footerTestId,
  footerEmphasis = false,
  closeLabel = 'Fermer les mécaniques, ÉCHAP',
  getAnchorElement,
  isInsideOwner,
  getInitialFocus,
  onClose,
  children,
}: {
  /** Nom accessible du dialogue (« Mécaniques de la réponse »). */
  label: string
  testId: string
  /** Titre mono, en capitales à l'affichage. */
  title: string
  footer: string
  footerTestId: string
  /** Pied qui dit qu'une saisie n'est pas enregistrée : plus contrasté. */
  footerEmphasis?: boolean
  /** Nom accessible du bouton « ÉCHAP ». */
  closeLabel?: string
  getAnchorElement: () => HTMLElement | null
  /** Clic dans la rangée de boutons d'origine : ce n'est pas « dehors », le bouton décide. */
  isInsideOwner: (target: Node) => boolean
  /** Contrôle qui prend le focus à l'ouverture ; absent : le popover lui-même. */
  getInitialFocus?: () => HTMLElement | null
  /** `restoreFocus` : le focus revient au bouton d'origine (ÉCHAP, bouton « ÉCHAP »). */
  onClose: (restoreFocus: boolean) => void
  children: ReactNode
}) {
  const sectionRef = useRef<HTMLElement>(null)
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null)
  const lastRect = useRef<DOMRect | null>(null)

  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const getAnchorRef = useRef(getAnchorElement)
  getAnchorRef.current = getAnchorElement
  const insideOwnerRef = useRef(isInsideOwner)
  insideOwnerRef.current = isInsideOwner
  const initialFocusRef = useRef(getInitialFocus)
  initialFocusRef.current = getInitialFocus

  // Suit le bouton à l'écran (déplacement et zoom du canvas, défilement du Script).
  useLayoutEffect(() => {
    let frame = 0
    const follow = () => {
      // Bouton disparu pendant l'édition (delta vidé, trait retiré) : le popover reste où il est.
      const element = getAnchorRef.current()
      if (element?.isConnected) lastRect.current = element.getBoundingClientRect()
      const rect = lastRect.current
      const section = sectionRef.current
      if (rect && section) {
        const height = section.offsetHeight
        const below = rect.bottom + ANCHOR_GAP_PX
        const above = rect.top - ANCHOR_GAP_PX - height
        const preferred = below + height > window.innerHeight && above >= VIEWPORT_MARGIN_PX ? above : below
        // Plus haut que la place de part et d'autre : borné à la fenêtre, son contenu défile.
        const top = Math.max(
          VIEWPORT_MARGIN_PX,
          Math.min(preferred, window.innerHeight - height - VIEWPORT_MARGIN_PX)
        )
        const left = Math.max(
          VIEWPORT_MARGIN_PX,
          Math.min(rect.left - ANCHOR_LEFT_SHIFT_PX, window.innerWidth - MECHANICS_POPOVER_WIDTH_PX - VIEWPORT_MARGIN_PX)
        )
        setPosition((previous) => (previous && previous.left === left && previous.top === top ? previous : { left, top }))
      }
      if (typeof requestAnimationFrame === 'function') frame = requestAnimationFrame(follow)
    }
    follow()
    return () => {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame)
    }
  }, [])

  // Le popover reste `visibility: hidden` tant qu'il n'est pas placé, et un navigateur ne focalise
  // pas un élément caché : le focus initial attend la première position.
  const placed = position !== null
  const focusedOnce = useRef(false)
  useLayoutEffect(() => {
    if (!placed || focusedOnce.current) return
    focusedOnce.current = true
    const initial = initialFocusRef.current?.()
    ;(initial ?? sectionRef.current)?.focus({ preventScroll: true })
  }, [placed])

  useEffect(() => (sectionRef.current ? keepFocusInside(sectionRef.current) : undefined), [])

  useEffect(() => {
    // En capture : ÉCHAP ferme le popover avant tout champ, la carte ou React Flow.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return
      if (suggestionListOpen(sectionRef.current)) return
      event.preventDefault()
      event.stopPropagation()
      onCloseRef.current(true)
    }
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (!target || sectionRef.current?.contains(target) || insideOwnerRef.current(target)) return
      // Liste de suggestions d'un champ du popover, rendue à part dans `body`.
      if (target instanceof Element && target.closest('[role="listbox"]')) return
      onCloseRef.current(false)
    }
    document.addEventListener('keydown', onKeyDown, true)
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      document.removeEventListener('pointerdown', onPointerDown, true)
    }
  }, [])

  return createPortal(
    <section
      ref={sectionRef}
      role="dialog"
      aria-label={label}
      data-testid={testId}
      tabIndex={-1}
      className="dg-focus-panel"
      onClick={stopEvent}
      onDoubleClick={stopEvent}
      onContextMenu={stopEvent}
      onKeyDown={onPopoverKeyDown}
      style={{
        position: 'fixed',
        left: position?.left ?? 0,
        top: position?.top ?? 0,
        visibility: position ? 'visible' : 'hidden',
        zIndex: layer.anchoredPopover,
        width: MECHANICS_POPOVER_WIDTH_PX,
        maxWidth: `calc(100vw - ${2 * VIEWPORT_MARGIN_PX}px)`,
        maxHeight: `calc(100vh - ${2 * VIEWPORT_MARGIN_PX}px)`,
        overflowY: 'auto',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        gap: 9,
        padding: 14,
        background: redesignSurface.node,
        border: `1px solid ${redesignNodeBorder.strong}`,
        borderRadius: redesignRadius.node,
        boxShadow: `0 2px 10px ${redesignShadow.a40}, 0 18px 40px ${redesignShadow.a45}`,
        fontFamily: redesignFont.sans,
        color: redesignText.body,
        textAlign: 'left',
        cursor: 'default',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 9 }}>
        <span
          style={{
            fontFamily: redesignFont.mono,
            fontSize: '10px',
            letterSpacing: '0.12em',
            color: redesignText.secondary,
            textTransform: 'uppercase',
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {title}
        </span>
        <button
          type="button"
          aria-label={closeLabel}
          onClick={() => onClose(true)}
          style={{
            ...mechanicsLinkButtonStyle,
            fontFamily: redesignFont.mono,
            fontSize: '10px',
            letterSpacing: '0.05em',
          }}
        >
          ÉCHAP
        </button>
      </div>
      {children}
      <span
        data-testid={footerTestId}
        role="status"
        style={{
          fontFamily: redesignFont.mono,
          fontSize: '10px',
          letterSpacing: '0.05em',
          color: footerEmphasis ? redesignText.body : redesignText.secondary,
        }}
      >
        {footer}
      </span>
    </section>,
    document.body
  )
}
