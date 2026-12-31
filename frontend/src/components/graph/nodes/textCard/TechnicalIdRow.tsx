import type { CSSProperties } from 'react'
import { useGddStaleIndicator } from '../../../../hooks/useGddStaleIndicator'
import { redesignHairline, redesignState, redesignText } from '../../../../theme/redesignTokens'
import { InactiveAction } from '../../../shared/InactiveAction'
import { LINE_MECHANICS_ANCHOR } from '../../../scene/mechanics/lineMechanicsModel'
import { lineConditionChipStyle, type LineMechanicsControls } from '../../../scene/mechanics/useLineMechanics'
import type { TextCardData } from './cardModel'
import { monoStyle } from './cardStyles'

const technicalIdRowStyle: CSSProperties = {
  ...monoStyle,
  letterSpacing: 'normal',
  display: 'flex',
  alignItems: 'center',
  gap: 9,
  padding: '7px 14px',
  borderBottom: `1px solid ${redesignHairline.standard}`,
  color: redesignText.muted,
  whiteSpace: 'nowrap',
}

const GDD_STALE_REASON = 'GDD modifié depuis la génération : régénérer la réplique pour en tenir compte.'

/** Sans geste : un bouton seulement pour se lire au clavier et au doigt. */
const staleBadgeStyle: CSSProperties = {
  flex: 'none',
  padding: 0,
  border: 'none',
  background: 'transparent',
  font: 'inherit',
  color: redesignState.pending,
  cursor: 'help',
  opacity: 1,
}

const ellipsisStyle: CSSProperties = { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }

/**
 * Rangée mono de la carte technique (board `Graphe`) : id, tag, « GDD↑ » si le contexte GDD de la
 * génération est périmé (contrôle lancé seulement ici, en vue technique), « COND. » si la réplique
 * a une condition d'entrée.
 */
export function TechnicalIdRow({
  nodeId,
  data,
  condition,
  controls,
}: {
  nodeId: string
  data: TextCardData
  condition: string
  controls: LineMechanicsControls
}) {
  const stale = useGddStaleIndicator({
    contextGddContentFingerprint: data.contextGddContentFingerprint,
    gddContextSelectionsSnapshot: data.gddContextSelectionsSnapshot,
  })
  const tag = typeof data.tag === 'string' ? data.tag.trim() : ''
  return (
    <div data-testid="text-card-tech-ids" style={technicalIdRowStyle}>
      <span data-testid="text-card-node-id" title={nodeId} style={{ ...ellipsisStyle, flex: '0 1 auto' }}>
        {nodeId}
      </span>
      {tag && (
        <span
          data-testid="text-card-tag"
          title={`Étiquette : ${tag}`}
          style={{ ...ellipsisStyle, flex: '0 1000 auto', color: redesignText.secondary }}
        >
          {tag}
        </span>
      )}
      {stale && (
        <InactiveAction reason={GDD_STALE_REASON}>
          <button type="button" data-testid="gdd-stale-badge" className="nodrag nopan" style={staleBadgeStyle}>
            GDD↑
          </button>
        </InactiveAction>
      )}
      <span aria-hidden style={{ flex: 1 }} />
      {condition &&
        controls.anchor(
          LINE_MECHANICS_ANCHOR.condition,
          'COND.',
          `Condition d'entrée : ${condition}`,
          lineConditionChipStyle
        )}
    </div>
  )
}
