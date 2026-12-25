/**
 * Hôte du tiroir « Demander » (story 20.22), monté par chaque écran qui porte la palette CTRL+K
 * (scène et Accueil, Fiches, Réglages, Profils). Il dit à la palette si le tiroir est possible
 * (hors téléphone : pas de DEMANDER sous 768 px) et le ferme en quittant l'écran.
 */
import { useCallback, useEffect, type RefObject } from 'react'
import { useMediaQuery } from '../../../hooks/useMediaQuery'
import { useAskStore } from '../../../store/askStore'
import { SCENE_TABLET_QUERY } from '../shell/useSceneBinderLayout'
import { DrawerErrorBoundary } from '../../shared/AppErrorBoundary'
import { AskDrawer } from '../shell/sceneParts'

export interface AskDrawerHostProps {
  /** Reste de l'écran, `inert` tant que le tiroir est ouvert. */
  inertRootRef?: RefObject<HTMLElement>
}

export function AskDrawerHost({ inertRootRef }: AskDrawerHostProps) {
  const allowed = useMediaQuery(SCENE_TABLET_QUERY)
  useEffect(() => {
    useAskStore.getState().setDrawerAllowed(allowed)
  }, [allowed])
  useEffect(() => () => useAskStore.getState().setDrawerAllowed(false), [])
  const open = useAskStore((s) => s.isOpen && s.drawerAllowed)
  const close = useCallback(() => useAskStore.getState().close(), [])
  if (!open) return null
  return (
    <DrawerErrorBoundary onClose={close}>
      <AskDrawer onClose={close} inertRootRef={inertRootRef} />
    </DrawerErrorBoundary>
  )
}
