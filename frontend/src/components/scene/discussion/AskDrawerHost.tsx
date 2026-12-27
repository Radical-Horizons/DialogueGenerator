/**
 * Hôte du tiroir « Demander » (story 20.22), monté par chaque écran qui porte la palette CTRL+K
 * (scène et Accueil, Fiches, Réglages, Profils). Il tient le droit de l'ouvrir (hors téléphone :
 * pas de DEMANDER dans la palette sous 768 px ; compte seulement) ; quitter l'écran le ferme.
 */
import { useCallback, type RefObject } from 'react'
import { useDrawerHost } from '../../../hooks/useDrawerHost'
import { useMediaQuery } from '../../../hooks/useMediaQuery'
import { useAuthStore } from '../../../store/authStore'
import { useDrawerStore } from '../../../store/drawerStore'
import { SCENE_TABLET_QUERY } from '../../../hooks/useSceneBinderLayout'
import { DrawerErrorBoundary } from '../../shared/AppErrorBoundary'
import { AskDrawer } from '../shell/sceneParts'

export interface AskDrawerHostProps {
  /** Reste de l'écran, `inert` tant que le tiroir est ouvert. */
  inertRootRef?: RefObject<HTMLElement>
}

export function AskDrawerHost({ inertRootRef }: AskDrawerHostProps) {
  const wide = useMediaQuery(SCENE_TABLET_QUERY)
  const isGuest = useAuthStore((s) => s.user?.role === 'guest')
  const open = useDrawerHost('ask', wide && !isGuest)
  const close = useCallback(() => useDrawerStore.getState().closeDrawer('ask'), [])
  if (!open) return null
  return (
    <DrawerErrorBoundary onClose={close}>
      <AskDrawer onClose={close} inertRootRef={inertRootRef} />
    </DrawerErrorBoundary>
  )
}
