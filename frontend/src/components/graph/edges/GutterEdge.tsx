/**
 * Lien lointain des cartes de la scène (story 20.8, board `Graphe`) : un bout court dans la
 * gouttière droite de la carte, terminé par « → TITRE DE LA CARTE », un bouton qui centre la cible.
 * Aucun long fil ne traverse le graphe. Le fil garde l'`id` du lien du store : le sélectionner puis
 * SUPPR le détache comme un autre.
 */
import { memo } from 'react'
import {
  BaseEdge,
  EdgeLabelRenderer,
  internalsSymbol,
  useStore,
  type EdgeProps,
  type ReactFlowState,
} from 'reactflow'
import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { redesignFont, redesignSurface, redesignText } from '../../../theme/redesignTokens'
import { spreadGutterLabels, type GutterEnd } from '../../../utils/textCardGraph'
import { gutterWidth } from '../../../utils/textCardLayout'
import type { ZoomTier } from '../../../utils/zoomTiers'

/** Du bord de la carte au début du libellé. */
const STUB_PX = 18
/** Corps du libellé, lisible une fois la vue réduite au palier. */
const FONT_PX: Record<ZoomTier, number> = { write: 10, read: 15, situate: 26 }
const ROW_RATIO = 1.8

function labelOffset(state: ReactFlowState, source: string, end: GutterEnd, rowPx: number): number {
  const ports = state.nodeInternals.get(source)?.[internalsSymbol]?.handleBounds?.source ?? []
  const ys = end.ports.map((portId) => {
    const port = ports.find((bounds) => (bounds.id ?? '') === portId)
    return port ? port.y + port.height / 2 : 0
  })
  return spreadGutterLabels(ys, rowPx)[end.index] - ys[end.index]
}

export const GutterEdge = memo(function GutterEdge({
  id,
  source,
  target,
  sourceX,
  sourceY,
  style,
  interactionWidth,
  data,
}: EdgeProps<{ gutter: GutterEnd }>) {
  const tier = useGraphViewStore((s) => s.zoomTier)
  const spacingMode = useGraphStore((s) => s.layoutSpacingMode)
  const end = data?.gutter
  const fontPx = FONT_PX[tier]
  const rowPx = fontPx * ROW_RATIO
  const offset = useStore((state) => (end ? labelOffset(state, source, end, rowPx) : 0))
  if (!end) return null
  const labelX = sourceX + STUB_PX
  const labelY = sourceY + offset
  const path = `M${sourceX},${sourceY} C${sourceX + STUB_PX / 2},${sourceY} ${sourceX + STUB_PX / 2},${labelY} ${labelX - 4},${labelY}`
  return (
    <>
      <BaseEdge id={id} path={path} style={style} interactionWidth={interactionWidth} />
      <EdgeLabelRenderer>
        <button
          type="button"
          className="nodrag nopan nokey"
          data-testid="gutter-link"
          data-edge-id={id}
          // Hors de l'ordre de TAB : au clavier, TAB va de carte en carte dans l'ordre du flux (18.9 lot B).
          tabIndex={-1}
          aria-label={`Aller à la carte ${end.title}`}
          title={end.title}
          onClick={(event) => {
            event.stopPropagation()
            useGraphViewStore.getState().focusNode(target)
          }}
          onKeyDown={(event) => {
            // La carte sélectionnée n'est pas ce qui a le focus : ces touches la supprimeraient.
            if (event.key === 'Delete' || event.key === 'Backspace') event.stopPropagation()
          }}
          style={{
            position: 'absolute',
            transform: `translate(${labelX}px, ${labelY}px) translateY(-50%)`,
            maxWidth: gutterWidth(spacingMode) - STUB_PX,
            height: rowPx,
            padding: 0,
            border: 'none',
            background: redesignSurface.canvas,
            color: redesignText.body,
            fontFamily: redesignFont.mono,
            fontSize: fontPx,
            lineHeight: `${rowPx}px`,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            pointerEvents: 'all',
            cursor: 'pointer',
          }}
        >
          → {end.title}
        </button>
      </EdgeLabelRenderer>
    </>
  )
})
