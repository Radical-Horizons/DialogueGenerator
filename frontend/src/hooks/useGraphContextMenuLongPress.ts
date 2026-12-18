import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react'

export const CONTEXT_MENU_LONG_PRESS_MS = 500
export const CONTEXT_MENU_LONG_PRESS_MOVE_CANCEL_PX = 12

function readCoarsePointer(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false
  }
  return window.matchMedia('(pointer: coarse)').matches
}

export function useCoarsePointerMatch(): boolean {
  const [coarse, setCoarse] = useState(() => readCoarsePointer())

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(pointer: coarse)')
    const onChange = () => setCoarse(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  return coarse
}

/** Texte écrit sur place, rendu ou champ ouvert (story 20.18 lot B) : un appui long y sélectionne. */
export const IN_SITU_READ_CLASS = 'dg-in-situ-read'
export const IN_SITU_FIELD_CLASS = 'dg-in-situ-field'
/** Pointeur grossier : le texte rendu se sélectionne à l'appui long (React Flow l'interdit au nœud). */
export const IN_SITU_TOUCH_SELECTABLE_STYLE: CSSProperties = { userSelect: 'text', WebkitUserSelect: 'text' }

const EXEMPT_SELECTOR = [
  'button',
  'a',
  'input',
  'textarea',
  'select',
  '[role="menu"]',
  '[role="menuitem"]',
  '.react-flow__handle',
  `.${IN_SITU_READ_CLASS}`,
  `.${IN_SITU_FIELD_CLASS}`,
].join(', ')

/**
 * Un appui long ici ne doit pas ouvrir de menu : contrôles, ports, texte écrit sur place. Un
 * `[role="button"]` compte aussi, sauf le nœud React Flow lui-même, qui porte ce rôle dès qu'il
 * est focalisable.
 */
export function isLongPressExempt(target: Element): boolean {
  if (target.closest(EXEMPT_SELECTOR)) return true
  // React Flow pose lui-même `role="button"` sur un nœud ou un lien focalisable : eux gardent le menu.
  const roleButton = target.closest('[role="button"]')
  return roleButton !== null && !roleButton.matches('.react-flow__node, .react-flow__edge')
}

export interface GraphContextMenuLongPressHandlers {
  onPointerDownCapture: (e: ReactPointerEvent<Element>) => void
  onPointerMoveCapture: (e: ReactPointerEvent<Element>) => void
  onPointerUpCapture: (e: ReactPointerEvent<Element>) => void
  onPointerCancelCapture: (e: ReactPointerEvent<Element>) => void
  cancelForViewportInteraction: () => void
}

interface UseGraphContextMenuLongPressArgs {
  enabled: boolean
  onNodeLongPress: (nodeId: string, clientX: number, clientY: number) => void
  onPaneLongPress: (clientX: number, clientY: number) => void
}

/**
 * Long press tactile sur pane / nœud pour ouvrir les menus contextuels (équivalent clic droit, FR119).
 */
export function useGraphContextMenuLongPress({
  enabled,
  onNodeLongPress,
  onPaneLongPress,
}: UseGraphContextMenuLongPressArgs): GraphContextMenuLongPressHandlers {
  const timerRef = useRef<number | null>(null)
  const startRef = useRef<{ x: number; y: number; nodeId: string | null } | null>(null)
  const optsRef = useRef({ onNodeLongPress, onPaneLongPress })
  optsRef.current = { onNodeLongPress, onPaneLongPress }

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    startRef.current = null
  }, [])

  const cancelForViewportInteraction = useCallback(() => {
    clearTimer()
  }, [clearTimer])

  const onPointerDownCapture = useCallback(
    (e: ReactPointerEvent<Element>) => {
      if (!enabled) return
      if (e.pointerType !== 'touch') return
      const target = e.target as HTMLElement | null
      if (!target) return
      if (isLongPressExempt(target)) return

      const nodeEl = target.closest('.react-flow__node')
      const nodeId = nodeEl?.getAttribute('data-id') ?? null
      const inPane = target.closest('.react-flow__pane')
      if (!nodeEl && !inPane) return

      clearTimer()
      startRef.current = { x: e.clientX, y: e.clientY, nodeId }
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null
        const s = startRef.current
        startRef.current = null
        if (!s) return
        const { onNodeLongPress: onNode, onPaneLongPress: onPane } = optsRef.current
        if (s.nodeId) {
          onNode(s.nodeId, s.x, s.y)
        } else {
          onPane(s.x, s.y)
        }
      }, CONTEXT_MENU_LONG_PRESS_MS)
    },
    [enabled, clearTimer]
  )

  const onPointerMoveCapture = useCallback(
    (e: ReactPointerEvent<Element>) => {
      if (timerRef.current === null || startRef.current === null) return
      const s = startRef.current
      const dx = e.clientX - s.x
      const dy = e.clientY - s.y
      const thr = CONTEXT_MENU_LONG_PRESS_MOVE_CANCEL_PX
      if (dx * dx + dy * dy > thr * thr) {
        clearTimer()
      }
    },
    [clearTimer]
  )

  const onPointerUpCapture = useCallback(() => {
    clearTimer()
  }, [clearTimer])

  const onPointerCancelCapture = useCallback(() => {
    clearTimer()
  }, [clearTimer])

  useEffect(() => {
    if (!enabled) clearTimer()
    return clearTimer
  }, [enabled, clearTimer])

  return {
    onPointerDownCapture,
    onPointerMoveCapture,
    onPointerUpCapture,
    onPointerCancelCapture,
    cancelForViewportInteraction,
  }
}
