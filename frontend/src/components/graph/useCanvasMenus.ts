import { useCallback, useEffect, useRef, useState, type MouseEvent, type RefObject } from 'react'
import type { Node as ReactFlowNode, ReactFlowInstance } from 'reactflow'
import { useCoarsePointerMatch, useGraphContextMenuLongPress } from '../../hooks/useGraphContextMenuLongPress'
import { useGraphViewStore } from '../../store/graphViewStore'
import { clampContextMenuToViewport } from '../../utils/contextMenuPlacement'

/**
 * Menus d'une carte et du fond : clic droit, appui long au doigt, demande d'un autre composant
 * (`contextMenuRequest`). `readOnly` : aucun menu, le clic droit du navigateur reste empêché.
 */
export function useCanvasMenus(instanceRef: RefObject<ReactFlowInstance>, readOnly: boolean) {
  const [nodeMenu, setNodeMenu] = useState<{ id: string; top: number; left: number } | null>(null)
  const [paneMenu, setPaneMenu] = useState<{
    top: number
    left: number
    position: { x: number; y: number } | undefined
  } | null>(null)
  const suppressNextPaneClickRef = useRef(false)
  const coarsePointer = useCoarsePointerMatch()

  const closeMenus = useCallback(() => {
    setNodeMenu(null)
    setPaneMenu(null)
  }, [])

  const openNodeMenuAt = useCallback((nodeId: string, clientX: number, clientY: number) => {
    setPaneMenu(null)
    setNodeMenu({ id: nodeId, ...clampContextMenuToViewport(clientX, clientY, 200, 220) })
  }, [])

  const openPaneMenuAt = (clientX: number, clientY: number) => {
    setNodeMenu(null)
    setPaneMenu({
      ...clampContextMenuToViewport(clientX, clientY, 180, 90),
      position: instanceRef.current?.screenToFlowPosition({ x: clientX, y: clientY }),
    })
  }

  const longPress = useGraphContextMenuLongPress({
    enabled: coarsePointer && !readOnly,
    onNodeLongPress: (nodeId, x, y) => {
      suppressNextPaneClickRef.current = true
      openNodeMenuAt(nodeId, x, y)
    },
    onPaneLongPress: (x, y) => {
      suppressNextPaneClickRef.current = true
      openPaneMenuAt(x, y)
    },
  })

  /** Vrai une fois après un appui long : le clic qui le suit fermerait le menu qu'il vient d'ouvrir. */
  const consumeLongPressClick = () => {
    const suppressed = suppressNextPaneClickRef.current
    suppressNextPaneClickRef.current = false
    return suppressed
  }

  const contextMenuRequest = useGraphViewStore((s) => s.contextMenuRequest)
  useEffect(() => {
    if (!contextMenuRequest) return
    useGraphViewStore.getState().closeContextMenu()
    if (readOnly) return
    openNodeMenuAt(contextMenuRequest.nodeId, contextMenuRequest.x, contextMenuRequest.y)
  }, [contextMenuRequest, openNodeMenuAt, readOnly])

  const onNodeContextMenu = (event: MouseEvent, node: ReactFlowNode) => {
    event.preventDefault()
    if (!readOnly) openNodeMenuAt(node.id, event.clientX, event.clientY)
  }

  const onPaneContextMenu = (event: MouseEvent) => {
    event.preventDefault()
    if (!readOnly) openPaneMenuAt(event.clientX, event.clientY)
  }

  return { nodeMenu, paneMenu, closeMenus, longPress, consumeLongPressClick, onNodeContextMenu, onPaneContextMenu }
}
