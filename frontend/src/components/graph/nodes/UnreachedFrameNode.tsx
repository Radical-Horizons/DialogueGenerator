/**
 * Cadre « ▲ JAMAIS ATTEINTES — n » (story 20.7, lot B ; board `Paliers`, palier « situer ») :
 * pointillé autour d'un paquet de répliques qu'aucun chemin ne relie à l'ouverture. Le nœud
 * épouse la boîte de ses cartes ; marges, filet et libellé gardent leur taille à l'écran quel
 * que soit le zoom. Rien ne s'y clique : le canvas lui retire tout événement.
 */
import { memo } from 'react'
import { useStore, type NodeProps } from 'reactflow'
import { redesignFont, redesignRadius, redesignState } from '../../../theme/redesignTokens'
import { unreachedFrameLabel, type UnreachedFrameData } from '../../../utils/unreachedGroups'

/** Marges écran du board : 14 à gauche, 42 au-dessus (libellé), 10 à droite, 20 dessous. */
const FRAME_INSET = { left: 14, top: 42, right: 10, bottom: 20 }

export const UnreachedFrameNode = memo(function UnreachedFrameNode({ data }: NodeProps<UnreachedFrameData>) {
  const zoom = useStore((s) => s.transform[2])
  const k = zoom > 0 ? 1 / zoom : 1
  const label = unreachedFrameLabel(data.count)
  return (
    <div
      data-testid="unreached-frame"
      role="note"
      aria-label={`Répliques jamais atteintes : ${data.count}`}
      style={{
        position: 'absolute',
        left: -FRAME_INSET.left * k,
        top: -FRAME_INSET.top * k,
        right: -FRAME_INSET.right * k,
        bottom: -FRAME_INSET.bottom * k,
        boxSizing: 'border-box',
        border: `${k}px dashed ${redesignState.pending}`,
        borderRadius: redesignRadius.node * k,
        pointerEvents: 'none',
      }}
    >
      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: 14 * k,
          top: 8 * k,
          transform: `scale(${k})`,
          transformOrigin: 'top left',
          fontFamily: redesignFont.mono,
          fontSize: '10px',
          lineHeight: '13px',
          letterSpacing: '0.08em',
          color: redesignState.pending,
          whiteSpace: 'nowrap',
        }}
      >
        {label}
      </span>
    </div>
  )
})
