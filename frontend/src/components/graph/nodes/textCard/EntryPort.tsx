import { Handle, Position } from 'reactflow'
import { redesignFont, redesignText } from '../../../../theme/redesignTokens'
import { NEUTRAL_PORT, portStyle } from './cardStyles'

/** Port d'entrée ; « ? » dès qu'une condition de visibilité existe (board `Carte`, zone 2). */
export function EntryPort({ condition, readOnly }: { condition: string; readOnly: boolean }) {
  if (!condition) {
    return (
      <Handle
        type="target"
        position={Position.Left}
        isConnectable={!readOnly}
        style={{ ...portStyle(NEUTRAL_PORT, false), top: 15 }}
      />
    )
  }
  const label = `Entrée sous condition : ${condition}`
  return (
    <Handle
      type="target"
      position={Position.Left}
      isConnectable={!readOnly}
      role="img"
      aria-label={label}
      title={label}
      data-testid="text-card-conditional-entry"
      style={{
        ...portStyle(NEUTRAL_PORT, false),
        width: 16,
        height: 16,
        minWidth: 16,
        minHeight: 16,
        top: 15,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: redesignFont.mono,
        fontSize: '10px',
        lineHeight: 1,
        color: redesignText.strong,
      }}
    >
      <span aria-hidden style={{ pointerEvents: 'none' }}>
        ?
      </span>
    </Handle>
  )
}
