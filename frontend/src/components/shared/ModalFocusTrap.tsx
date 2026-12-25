/**
 * Clavier d'une fenêtre : focus dedans à l'ouverture, TAB y tourne, ÉCHAP la ferme sans atteindre
 * ce qui est dessous (tiroir, mode Focus, graphe), focus rendu à l'élément qui l'a ouverte. Se pose
 * autour de l'élément `aria-modal`, dans son portail s'il en a un, et seulement fenêtre ouverte.
 */
import { useCallback, useRef, type ReactNode } from 'react'
import { useModalDrawer } from '../../hooks/useModalDrawer'
import { useOpenerRef } from '../../hooks/useOpenerRef'

export function ModalFocusTrap({
  onClose,
  initialFocus,
  children,
}: {
  /** Absent : la fenêtre reste ouverte pendant un travail en cours, ÉCHAP n'y fait rien. */
  onClose?: () => void
  /** `panel` : focus sur la fenêtre elle-même (`tabIndex={-1}`), pas sur sa première commande. */
  initialFocus?: 'first' | 'panel'
  children: ReactNode
}) {
  const panelRef = useRef<HTMLElement | null>(null)
  const setPanel = useCallback((node: HTMLDivElement | null) => {
    panelRef.current = node?.querySelector<HTMLElement>('[aria-modal="true"]') ?? node
  }, [])
  const openerRef = useOpenerRef()
  useModalDrawer({ panelRef, onClose, returnFocusRef: openerRef, initialFocus })
  return (
    <div ref={setPanel} style={{ display: 'contents' }}>
      {children}
    </div>
  )
}
