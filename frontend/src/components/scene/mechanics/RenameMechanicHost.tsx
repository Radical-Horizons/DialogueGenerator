/** Monté par la scène : la fenêtre « Renommer une mécanique… » n'existe que tant qu'elle est ouverte. */
import { useCallback, useEffect } from 'react'
import { useRenameMechanicStore } from '../../../store/renameMechanicStore'
import { DrawerErrorBoundary } from '../../shared/AppErrorBoundary'
import { RenameMechanicWindow } from '../shell/sceneParts'

export function RenameMechanicHost({ allowed }: { allowed: boolean }) {
  const open = useRenameMechanicStore((state) => state.open)
  const setAllowed = useRenameMechanicStore((state) => state.setAllowed)
  useEffect(() => {
    setAllowed(allowed)
  }, [allowed, setAllowed])
  useEffect(() => () => setAllowed(false), [setAllowed])
  const close = useCallback(() => useRenameMechanicStore.getState().close(), [])
  if (!open || !allowed) return null
  return (
    <DrawerErrorBoundary onClose={close}>
      <RenameMechanicWindow />
    </DrawerErrorBoundary>
  )
}
