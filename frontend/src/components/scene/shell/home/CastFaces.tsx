import {
  redesignFont,
  redesignHairline,
  redesignSpeaker,
  redesignSurface,
  redesignText,
} from '../../../../theme/redesignTokens'
import { GddPortrait } from '../../../shared/GddPortrait'
import type { SceneCastEntry } from '../sceneHomeModel'

/**
 * Visages d'une carte ou de la carte REPRENDRE (board `Ambiance`, `person`) : portraits qui se
 * chevauchent en Pleine, initiales sur le fond relevé sinon ; le nom et le rôle restent dits.
 */
export function CastFaces({
  cast,
  size,
  overlap,
  leadColors = false,
}: {
  cast: SceneCastEntry[]
  size: 30 | 32
  /** Chevauchement d'un portrait ; les initiales se chevauchent de 6 px (board). */
  overlap: number
  /** Carte REPRENDRE réduite : le premier PNJ sur la couleur du locuteur (`t.spk`). */
  leadColors?: boolean
}) {
  return (
    <span data-testid="scene-home-cast" role="group" aria-label="Distribution" style={{ display: 'flex', flex: 'none' }}>
      {cast.map((member, index) => {
        const first = index === 0
        const ring = first
          ? `0 0 0 1px ${redesignHairline.chip}`
          : `0 0 0 2px ${redesignSurface.base}, 0 0 0 3px ${redesignHairline.chip}`
        const lead = leadColors && first && member.npcIndex === 0
        const initials = (
          <span
            aria-hidden="true"
            style={{
              width: size,
              height: size,
              flex: 'none',
              marginLeft: first ? 0 : -6,
              borderRadius: 99,
              background: lead ? redesignSpeaker.first : redesignSurface.nodeHeader,
              color: lead ? redesignSpeaker.on : redesignText.body,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: redesignFont.mono,
              fontSize: '10px',
              boxShadow: leadColors ? (first ? 'none' : `0 0 0 2px ${redesignSurface.base}`) : ring,
            }}
          >
            {member.initials}
          </span>
        )
        return (
          <span
            key={`${member.role}:${member.name}`}
            role="img"
            aria-label={`${member.name}, ${member.role === 'pc' ? 'PJ' : 'PNJ'}`}
            title={member.name}
            style={{ display: 'flex', position: 'relative', zIndex: cast.length - index }}
          >
            <GddPortrait
              entryId={member.entryId}
              size={size}
              fallback={initials}
              ariaHidden
              testId="scene-home-cast-portrait"
              style={{ marginLeft: first ? 0 : -overlap, boxShadow: ring }}
            />
          </span>
        )
      })}
    </span>
  )
}
