import { redesignFont, redesignSpeaker, redesignSurface, redesignText } from '../../../../theme/redesignTokens'
import { GddPortrait } from '../../../shared/GddPortrait'
import type { SceneCastEntry } from '../sceneHomeModel'

const NPC_CHIP_COLORS = [redesignSpeaker.first, redesignSpeaker.second]

export function CastChip({ member }: { member: SceneCastEntry }) {
  const npcColor = member.npcIndex !== null ? NPC_CHIP_COLORS[member.npcIndex] : undefined
  const initials = (
    <span
      aria-hidden="true"
      style={{
        width: 20,
        height: 20,
        flex: 'none',
        borderRadius: 99,
        background: npcColor ?? redesignSurface.nodeHeader,
        color: npcColor ? redesignSurface.canvas : redesignText.body,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: redesignFont.mono,
        fontSize: '10px',
      }}
    >
      {member.initials}
    </span>
  )
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
      {/* Lot B (20.20) : en Pleine, le portrait de la fiche à la place des initiales, même taille. */}
      <GddPortrait entryId={member.entryId} size={20} fallback={initials} testId="scene-home-cast-portrait" />
      <span
        style={{
          minWidth: 0,
          fontSize: '12.5px',
          color: redesignText.body,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {member.name}
      </span>{' '}
      <span
        style={{
          flex: 'none',
          fontFamily: redesignFont.mono,
          fontSize: '10px',
          letterSpacing: '0.08em',
          color: redesignText.label,
        }}
      >
        {member.role === 'pc' ? 'PJ' : 'PNJ'}
      </span>
    </span>
  )
}
