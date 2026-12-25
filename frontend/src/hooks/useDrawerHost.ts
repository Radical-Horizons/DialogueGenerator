/**
 * L'écran qui affiche une sorte de tiroir en tient le droit tant qu'il est monté, et reçoit ce qu'il
 * doit afficher. Droit perdu ou écran quitté : le tiroir se ferme (`drawerStore`).
 */
import { useEffect } from 'react'
import { useDrawerStore, type DrawerKind, type DrawerTarget } from '../store/drawerStore'

export function useDrawerHost<K extends DrawerKind>(
  kind: K,
  allowed: boolean,
): Extract<DrawerTarget, { kind: K }> | null {
  useEffect(() => {
    if (!allowed) return
    useDrawerStore.getState().setAllowed(kind, true)
    return () => useDrawerStore.getState().setAllowed(kind, false)
  }, [kind, allowed])
  const open = useDrawerStore((state) => (state.open?.kind === kind ? state.open : null))
  // Le droit du rendu en cours l'emporte : l'effet ne retire celui du store qu'après l'affichage.
  return allowed ? (open as Extract<DrawerTarget, { kind: K }> | null) : null
}
