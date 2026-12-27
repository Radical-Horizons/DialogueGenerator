/** Puces du bandeau de la fiche de scène : distribution et lieu (boards `Main` et `Ambiance`). */
import { useGddImage } from '../../store/gddImageStore'
import {
  redesignAccent,
  redesignAmbiance,
  redesignFont,
  redesignPalette,
  redesignRadius,
  redesignText,
} from '../../theme/redesignTokens'
import { entityInitials } from '../../utils/entityInitials'
import { TINT_NAMES, tintAccent, type TintKey } from '../../utils/sceneAmbiance'
import { GddPortrait } from '../shared/GddPortrait'
import { chipMono, ellipsis } from './sceneStyles'
import { pastilleColors } from './script/scriptMarginModel'

/**
 * Puce de distribution du bandeau : rond aux initiales sur la couleur du locuteur (celle du Script ;
 * le PJ sur fond relevé), nom, rôle en mono. Board `Main` (Ambiance Aucune) : capsule de 26 px, rond
 * de 18 px ; board `Ambiance` (Pleine, Réduite) : capsule de 30 px, pastille de 28 px.
 */
export function DistributionChip({
  name,
  entryId,
  role,
  color,
  large,
}: {
  name: string
  entryId: string | null
  role: 'PNJ' | 'PJ'
  color: string | null
  large: boolean
}) {
  const pastille = pastilleColors(color)
  const initials = (
    <span
      aria-hidden="true"
      style={{
        width: large ? 28 : 18,
        height: large ? 28 : 18,
        flex: 'none',
        borderRadius: redesignRadius.chip,
        background: pastille.background,
        color: pastille.color,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: redesignFont.mono,
        fontSize: '10px',
      }}
    >
      {entityInitials(name)}
    </span>
  )
  return (
    <span
      data-testid="scene-sheet-chip"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 7,
        height: large ? 30 : 26,
        boxSizing: 'border-box',
        padding: large ? '0 10px 0 1px' : '0 10px 0 4px',
        borderRadius: redesignRadius.chip,
        border: `1px solid ${redesignPalette.border}`,
        flex: '0 1 auto',
        minWidth: 0,
      }}
    >
      {large ? <GddPortrait entryId={entryId} size={28} fallback={initials} testId="scene-sheet-portrait" /> : initials}
      <span
        style={{
          fontSize: '12.5px',
          color: redesignText.body,
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {name}
      </span>
      <span
        style={{
          fontFamily: redesignFont.mono,
          fontSize: '10px',
          letterSpacing: '0.08em',
          color: redesignText.label,
          flex: 'none',
        }}
      >
        {role}
      </span>
    </span>
  )
}

/**
 * Puce de lieu du bandeau : « LIEU », nom ; teintée, point et nom de la teinte (board `Ambiance`).
 * Sans lieu (R22-A3), point pointillé et « à préciser ». Lieu déduit par le serveur : « DÉDUIT ».
 */
export function PlaceChip({
  name,
  entryId,
  tint,
  large,
  inferred,
}: {
  name: string | null
  entryId: string | null
  tint: TintKey | null
  large: boolean
  inferred: boolean
}) {
  // Lot B : un lieu illustré montre son portrait de 28 px à la place du point (Pleine).
  const portrait = useGddImage(large ? entryId : null, 'portrait')
  const dot =
    tint || name === null ? (
      <span
        aria-hidden="true"
        data-testid="scene-sheet-place-dot"
        style={{
          width: 6,
          height: 6,
          flex: 'none',
          boxSizing: 'border-box',
          borderRadius: redesignRadius.chip,
          ...(tint
            ? { background: tintAccent(tint) }
            : { background: 'transparent', border: `1px dashed ${redesignAmbiance.dashed}` }),
        }}
      />
    ) : null
  return (
    <span
      data-testid="scene-sheet-place-chip"
      data-tint={tint ?? undefined}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 7,
        height: large ? 30 : 26,
        boxSizing: 'border-box',
        padding: portrait ? '0 10px 0 1px' : '0 10px',
        borderRadius: redesignRadius.chip,
        border: `1px solid ${redesignPalette.border}`,
        flex: '0 1 auto',
        minWidth: 0,
      }}
    >
      {portrait ? <GddPortrait entryId={entryId} size={28} fallback={dot} testId="scene-sheet-place-portrait" /> : dot}
      <span style={chipMono('0.08em')}>LIEU</span>
      {name === null ? (
        <span style={{ ...ellipsis, fontSize: '12.5px', color: redesignText.muted }}>à préciser</span>
      ) : (
        <span style={{ ...ellipsis, fontSize: '12.5px', color: redesignText.body }}>{name}</span>
      )}
      {tint ? <span style={chipMono('0.06em')}>{TINT_NAMES[tint]}</span> : null}
      {inferred && name !== null ? <PlaceInferredMark /> : null}
    </span>
  )
}

/** Marque d'un lieu déduit : il s'efface dès que l'auteur choisit un lieu dans la fiche. */
export function PlaceInferredMark() {
  return (
    <span
      data-testid="scene-sheet-place-inferred"
      title="Lieu déduit du début de la scène ; choisir un lieu dans la fiche le remplace."
      style={{ ...chipMono('0.08em'), color: redesignAccent.text }}
    >
      DÉDUIT
    </span>
  )
}
