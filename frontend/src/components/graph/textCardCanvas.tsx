/**
 * Comportements du canvas propres aux cartes de texte de la scène (stories 20.2, 20.7) :
 * palier de zoom posé à la fin des mouvements, carte sélectionnée ramenée en vue.
 */
import { useEffect } from 'react'
import { useReactFlow, useStore, useStoreApi } from 'reactflow'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'
import { zoomTierForZoom } from '../../utils/zoomTiers'
import { revealTallCardViewportY } from '../../utils/textCardLayout'

/** Délai de stabilité d'un zoom programmé, que React Flow ne signale pas par `onMoveEnd`. */
const PROGRAMMATIC_ZOOM_SETTLE_MS = 120
export function TextCardCanvasEffects({
  gestureRef,
}: {
  gestureRef: React.MutableRefObject<boolean>
}) {
  const zoom = useStore((s) => s.transform[2])
  const storeApi = useStoreApi()
  const { getNode, setViewport } = useReactFlow()

  // Pendant un geste, rien : c'est `onMoveEnd` qui pose le palier. Les zooms programmés
  // (ajuster, boutons, recentrage) n'émettent pas `onMoveEnd` : ils sont repris ici.
  useEffect(() => {
    if (gestureRef.current) return
    const timer = window.setTimeout(() => {
      if (!gestureRef.current) {
        useGraphViewStore.getState().setZoomTier(zoomTierForZoom(zoom))
      }
    }, PROGRAMMATIC_ZOOM_SETTLE_MS)
    return () => window.clearTimeout(timer)
  }, [zoom, gestureRef])

  // Une carte peut dépasser l'écran (réponses jamais coupées) : la sélectionner la fait
  // défiler en vue, son haut sous le bord du canvas (README § 14, écart 3).
  const selectedNodeId = useGraphStore((s) => s.selectedNodeId)
  useEffect(() => {
    if (!selectedNodeId) return
    const frame = window.requestAnimationFrame(() => {
      const node = getNode(selectedNodeId)
      if (!node || node.type !== 'dialogueNode' || !node.height) return
      const { transform, height: paneHeight } = storeApi.getState()
      const [x, viewportY, currentZoom] = transform
      const y = revealTallCardViewportY({
        cardY: node.positionAbsolute?.y ?? node.position.y,
        cardHeight: node.height,
        zoom: currentZoom,
        viewportY,
        paneHeight,
      })
      if (y !== null) setViewport({ x, y, zoom: currentZoom }, { duration: 200 })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [selectedNodeId, getNode, setViewport, storeApi])

  return null
}
