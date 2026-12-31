/**
 * Classeur en tiroir sous 1024 px (story 20.5, lot D ; README § 11 et § 12) : panneau par-dessus
 * la scène avec voile. ÉCHAP ou clic sur le voile ferment ; le focus entre dans le tiroir à
 * l'ouverture, y reste tant qu'il est ouvert et revient au bouton « Classeur » à la fermeture ;
 * le reste de l'enveloppe est `inert` pendant ce temps. Changer d'adresse le ferme aussi : « Toutes les
 * scènes » et « Précédent » restent sur `/scene`, donc rien d'autre ne le démonterait.
 */
import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { useLocation } from 'react-router-dom'
import { redesignBackdrop, redesignHairline, redesignSurface } from '../../../theme/redesignTokens'
import { layer } from '../../../theme/layers'
import { useModalDrawer } from '../../../hooks/useModalDrawer'

export interface SceneBinderDrawerProps {
  onClose: () => void
  /** Bouton qui a ouvert le tiroir : il reprend le focus à la fermeture. */
  returnFocusRef: RefObject<HTMLElement>
  /** Reste de l'enveloppe, `inert` tant que le tiroir est ouvert. */
  inertRootRef?: RefObject<HTMLElement>
  children: ReactNode
}

export function SceneBinderDrawer({ onClose, returnFocusRef, inertRootRef, children }: SceneBinderDrawerProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  useModalDrawer({ panelRef, onClose, returnFocusRef, inertRootRef })
  const { key } = useLocation()
  const openedAtRef = useRef(key)
  useEffect(() => {
    if (key !== openedAtRef.current) onCloseRef.current()
  }, [key])

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: layer.drawer }}>
      <div
        data-testid="scene-binder-scrim"
        aria-hidden="true"
        onClick={() => onCloseRef.current()}
        style={{ position: 'absolute', inset: 0, background: redesignBackdrop.a55 }}
      />
      <div
        ref={panelRef}
        data-testid="scene-binder-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Classeur"
        aria-keyshortcuts="Escape"
        tabIndex={-1}
        className="dg-focus-panel"
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: 0,
          width: 'min(300px, calc(100vw - 48px))',
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          background: redesignSurface.base,
          borderRight: `1px solid ${redesignHairline.strong}`,
        }}
      >
        {children}
      </div>
    </div>
  )
}
