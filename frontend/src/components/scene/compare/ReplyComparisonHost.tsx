/**
 * Monté par la scène : la fenêtre « Comparer deux répliques » (story 12.2) n'existe que tant qu'elle
 * est ouverte. Une des deux répliques supprimée la ferme et le dit ; un changement de scène ou une
 * fenêtre passée sous 768 px la ferme sans rien dire.
 */
import { useCallback, useEffect } from 'react'
import { useGraphStore } from '../../../store/graphStore'
import { useReplyComparisonStore } from '../../../store/replyComparisonStore'
import { toastManager } from '../../../store/toastStore'
import { readNodes } from '../../../utils/scriptPath'
import { DrawerErrorBoundary } from '../../shared/AppErrorBoundary'
import { ReplyComparisonWindow } from '../shell/sceneParts'
import { COMPARISON_LABELS } from './comparisonLabels'

export function ReplyComparisonHost({
  allowed,
  onGoTo,
}: {
  allowed: boolean
  /** « aller à » : montre la réplique dans la vue ouverte. */
  onGoTo: (nodeId: string) => void
}) {
  const firstId = useReplyComparisonStore((state) => state.firstId)
  const secondId = useReplyComparisonStore((state) => state.secondId)
  const documentId = useReplyComparisonStore((state) => state.documentId)
  const setAllowed = useReplyComparisonStore((state) => state.setAllowed)
  useEffect(() => {
    setAllowed(allowed)
  }, [allowed, setAllowed])
  useEffect(() => () => setAllowed(false), [setAllowed])

  const open = firstId !== null
  const otherScene = useGraphStore((state) => open && state.documentId !== documentId)
  const missing = useGraphStore((state) => {
    if (firstId === null) return false
    const ids = new Set(readNodes((state.document as { nodes?: unknown } | null)?.nodes).map((node) => node.id))
    return !ids.has(firstId) || (secondId !== null && !ids.has(secondId))
  })
  const close = useCallback(() => useReplyComparisonStore.getState().close(), [])
  useEffect(() => {
    if (!open || !allowed || (!otherScene && !missing)) return
    close()
    if (!otherScene) {
      toastManager.show(COMPARISON_LABELS.closedByRemoval, 'info', undefined, undefined, { placement: 'scene' })
    }
  }, [open, allowed, otherScene, missing, close])

  if (firstId === null || !allowed || otherScene || missing) return null
  return (
    <DrawerErrorBoundary onClose={close}>
      <ReplyComparisonWindow firstId={firstId} secondId={secondId} onClose={close} onGoTo={onGoTo} />
    </DrawerErrorBoundary>
  )
}
