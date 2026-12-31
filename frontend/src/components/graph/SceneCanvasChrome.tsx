import type { CSSProperties } from 'react'
import { MiniMap, useStore, type Node as ReactFlowNode } from 'reactflow'
import {
  redesignAccent,
  redesignControl,
  redesignFont,
  redesignNodeBorder,
  redesignRadius,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import { useSceneTargetHeight } from '../../hooks/useSceneBinderLayout'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'
import { CANVAS_CORNER_CHROME } from '../../utils/frameWholeGraph'
import { SELECT_LINE_REASON } from '../../utils/inactiveReasons'
import { InactiveAction } from '../shared/InactiveAction'
import { UNREACHED_FRAME_NODE_TYPE } from '../../utils/unreachedGroups'
import { ZOOM_TIER_LABELS } from '../../utils/zoomTiers'

/** Barrette de zoom de la scène (board `Graphe`) : à droite, au-dessus de la carte. */
const sceneZoomBarButtonStyle: CSSProperties = {
  width: 30,
  height: '100%',
  border: 'none',
  background: 'transparent',
  color: redesignText.body,
  cursor: 'pointer',
  fontFamily: 'inherit',
  fontSize: 'inherit',
}
const sceneZoomBarWordStyle: CSSProperties = {
  ...sceneZoomBarButtonStyle,
  width: 'auto',
  padding: '0 9px',
  letterSpacing: 'inherit',
}

function ZoomBarRule() {
  return <span aria-hidden="true" style={{ width: 1, height: 18, background: redesignControl.border }} />
}

/**
 * « 100 % · ÉCRIRE ». Seul abonné au zoom, arrondi au pourcent : déplacer la vue ne redessine ni lui ni
 * le canvas (`GraphCanvas.renders.test.tsx`). Le palier est celui posé à la fin du geste.
 */
function ZoomLevel({ narrow }: { narrow: boolean }) {
  const percent = useStore((s) => Math.round(s.transform[2] * 100))
  const tier = useGraphViewStore((s) => s.zoomTier)
  return (
    <span data-testid="graph-zoom-level" style={{ padding: narrow ? '0 9px' : '0 5px', whiteSpace: 'nowrap' }}>
      {`${percent} % · ${ZOOM_TIER_LABELS[tier]}`}
    </span>
  )
}

/** Ramène la réplique sélectionnée au milieu du canvas. */
function RecenterButton() {
  const selectedNodeId = useGraphStore((s) => s.selectedNodeId)
  return (
    <InactiveAction reason={selectedNodeId ? null : SELECT_LINE_REASON}>
      <button
        type="button"
        data-testid="btn-focus-selected-node"
        title="Recentrer sur la réplique sélectionnée"
        onClick={() => selectedNodeId && useGraphViewStore.getState().focusNode(selectedNodeId)}
        style={{ ...sceneZoomBarWordStyle, color: selectedNodeId ? redesignText.body : redesignText.label }}
      >
        RECENTRER
      </button>
    </InactiveAction>
  )
}

/** Carte de la scène : cadre 196 × 118, 9 px de marge, titre mono puis le plan. */
const SCENE_MINIMAP = { right: 20, bottom: 20, width: 196, height: 118, padding: 9, titleHeight: 13, gap: 5 }
const SCENE_ZOOM_BAR_BOTTOM_ABOVE_MINIMAP = SCENE_MINIMAP.bottom + SCENE_MINIMAP.height + 10

/** Répliques écrites, comme au classeur ; pas les nœuds du canvas. */
const sceneMinimapTitle = (replyCount: number) =>
  `CARTE · ${replyCount} ${replyCount > 1 ? 'RÉPLIQUES' : 'RÉPLIQUE'}`

/** Couleur d'un nœud sur la carte de la scène : neutre, accent pour la sélection, cadres absents. */
function sceneMinimapNodeColor(node: ReactFlowNode): string {
  if (node.type === UNREACHED_FRAME_NODE_TYPE) return 'transparent'
  if (node.selected) return redesignAccent.base
  return redesignNodeBorder.strong
}

interface SceneCanvasChromeProps {
  /** Canvas étroit : compteur et RECENTRER (le pincement fait le reste, FR119), pas de carte. */
  narrow: boolean
  /** Répliques écrites. */
  replyCount: number
  onZoomOut: () => void
  onZoomIn: () => void
  onFit: () => void
}

/**
 * Chrome du canvas de la scène (story 20.7, lot B ; board `Graphe`) : barrette
 * « − 100 % · ÉCRIRE + │ RECENTRER │ AJUSTER » à droite, au-dessus de la carte « CARTE · n RÉPLIQUES »,
 * toujours affichée.
 */
export function SceneCanvasChrome({ narrow, replyCount, onZoomOut, onZoomIn, onFit }: SceneCanvasChromeProps) {
  const inner = SCENE_MINIMAP.padding + 1
  const barHeight = useSceneTargetHeight(30)
  return (
    <>
      <div
        data-testid="graph-zoom-bar"
        {...CANVAS_CORNER_CHROME}
        data-export-exclude
        aria-label="Zoom"
        style={{
          position: 'absolute',
          right: SCENE_MINIMAP.right,
          bottom: narrow ? SCENE_MINIMAP.bottom : SCENE_ZOOM_BAR_BOTTOM_ABOVE_MINIMAP,
          zIndex: 5,
          display: 'flex',
          alignItems: 'center',
          height: barHeight,
          boxSizing: 'border-box',
          border: `1px solid ${redesignControl.border}`,
          borderRadius: redesignRadius.control,
          background: redesignSurface.base,
          fontFamily: redesignFont.mono,
          fontSize: '10.5px',
          letterSpacing: '0.05em',
          color: redesignText.body,
          overflow: 'hidden',
        }}
      >
        {!narrow && (
          <button type="button" aria-label="Dézoomer" onClick={onZoomOut} style={sceneZoomBarButtonStyle}>
            −
          </button>
        )}
        <ZoomLevel narrow={narrow} />
        {!narrow && (
          <>
            <button type="button" aria-label="Zoomer" onClick={onZoomIn} style={sceneZoomBarButtonStyle}>
              +
            </button>
          </>
        )}
        <ZoomBarRule />
        <RecenterButton />
        {!narrow && (
          <>
            <ZoomBarRule />
            <button type="button" onClick={onFit} style={sceneZoomBarWordStyle}>
              AJUSTER
            </button>
          </>
        )}
      </div>
      {!narrow && (
        <>
          <div
            data-testid="graph-scene-minimap"
            {...CANVAS_CORNER_CHROME}
            data-export-exclude
            aria-label="Carte du graphe"
            role="group"
            style={{
              position: 'absolute',
              right: SCENE_MINIMAP.right,
              bottom: SCENE_MINIMAP.bottom,
              zIndex: 4,
              width: SCENE_MINIMAP.width,
              height: SCENE_MINIMAP.height,
              boxSizing: 'border-box',
              padding: SCENE_MINIMAP.padding,
              border: `1px solid ${redesignControl.border}`,
              borderRadius: redesignRadius.control,
              background: redesignSurface.base,
              pointerEvents: 'none',
            }}
          >
            <span
              data-testid="graph-scene-minimap-title"
              style={{
                display: 'block',
                fontFamily: redesignFont.mono,
                fontSize: '10px',
                lineHeight: `${SCENE_MINIMAP.titleHeight}px`,
                letterSpacing: '0.1em',
                color: redesignText.label,
                whiteSpace: 'nowrap',
              }}
            >
              {sceneMinimapTitle(replyCount)}
            </span>
          </div>
          <MiniMap
            nodeColor={sceneMinimapNodeColor}
            nodeBorderRadius={2}
            maskColor={redesignSurface.canvasMask}
            style={{
              position: 'absolute',
              right: SCENE_MINIMAP.right + inner,
              bottom: SCENE_MINIMAP.bottom + inner,
              margin: 0,
              zIndex: 5,
              width: SCENE_MINIMAP.width - 2 * inner,
              height: SCENE_MINIMAP.height - 2 * inner - SCENE_MINIMAP.titleHeight - SCENE_MINIMAP.gap,
              background: 'transparent',
            }}
          />
        </>
      )}
    </>
  )
}
