/**
 * Fiche de scène repliée au téléphone (board `Mobile`) : un bouton de 44 px, visages, distribution
 * et lieu, qui déplie la fiche. Le titre est déjà dans l'en-tête ; le reste se lit déplié.
 */
import { MenuChevron } from '../shared/MenuChevron'
import type { CSSProperties, Ref } from 'react'
import { SCENE_TOUCH_TARGET_PX } from '../../constants'
import { redesignAccent, redesignFont, redesignRadius, redesignSurface, redesignText } from '../../theme/redesignTokens'
import { entityInitials } from '../../utils/entityInitials'
import type { SceneSheet } from '../../utils/sceneSheet'
import { GddPortrait } from '../shared/GddPortrait'
import { chipColor, pastilleColors } from './script/scriptMarginModel'
import { ellipsis } from './sceneStyles'

const FACE_SIZE = 20
/** Chevauchement du board : 14 px repris sur les 9 px d'écart. */
const FACE_OVERLAP = -14

const bandStyle: CSSProperties = {
  width: '100%',
  height: SCENE_TOUCH_TARGET_PX,
  boxSizing: 'border-box',
  display: 'flex',
  alignItems: 'center',
  gap: 9,
  padding: '0 14px',
  textAlign: 'left',
}

function Face({ name, entryId, color, style }: { name: string; entryId: string | null; color: string | null; style?: CSSProperties }) {
  const initials = (
    <span
      aria-hidden="true"
      style={{
        width: FACE_SIZE,
        height: FACE_SIZE,
        flex: 'none',
        borderRadius: redesignRadius.chip,
        ...pastilleColors(color),
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: redesignFont.mono,
        fontSize: '10px',
        ...style,
      }}
    >
      {entityInitials(name)}
    </span>
  )
  return <GddPortrait entryId={entryId} size={FACE_SIZE} fallback={initials} style={style} testId="scene-sheet-portrait" />
}

export function SceneSheetPhoneBand({
  sheet,
  unfold,
}: {
  sheet: SceneSheet
  /** Absent pour l'invité : la ligne se lit, elle ne s'ouvre pas. */
  unfold?: {
    /** Ce qui attend l'auteur dans la fiche (« 2 à vérifier ») ; prend la place de « fiche de scène ». */
    notice: string | null
    buttonRef: Ref<HTMLButtonElement>
    onUnfold: () => void
  }
}) {
  const [firstNpc, ...otherNpcs] = sheet.npcs
  const toFill = (label: string) => (unfold ? label : null)
  const [first, ...rest] = [
    firstNpc?.name ?? toFill('PNJ à préciser'),
    ...otherNpcs.map((npc) => npc.name),
    sheet.pc?.name || toFill('PJ à préciser'),
    sheet.place?.name.trim() || toFill('lieu à préciser'),
  ].filter((name) => name !== null)
  const content = (
    <>
      {firstNpc && (
        <Face name={firstNpc.name} entryId={firstNpc.entryId} color={chipColor(firstNpc.name, sheet.npcs)} />
      )}
      {sheet.pc?.name && (
        <Face
          name={sheet.pc.name}
          entryId={sheet.pc.entryId}
          color={null}
          style={firstNpc && { marginLeft: FACE_OVERLAP, boxShadow: `0 0 0 2px ${redesignSurface.base}` }}
        />
      )}
      <span style={{ ...ellipsis, flex: 1, fontSize: '13px', color: redesignText.secondary }}>
        <span style={{ color: redesignText.body }}>{first}</span>
        {rest.map((name) => ` · ${name}`).join('')}
      </span>
    </>
  )
  if (!unfold) {
    return (
      <div data-testid="scene-sheet-phone-band" style={bandStyle}>
        {content}
      </div>
    )
  }
  const { notice, buttonRef, onUnfold } = unfold
  return (
    <button
      ref={buttonRef}
      type="button"
      data-testid="scene-sheet-phone-band"
      aria-expanded={false}
      onClick={onUnfold}
      style={{ ...bandStyle, border: 'none', background: 'transparent', fontFamily: 'inherit', cursor: 'pointer' }}
    >
      {content}
      <span style={{ flex: 'none', fontSize: '12px', color: notice ? redesignAccent.text : redesignText.secondary }}>
        {notice ?? 'fiche de scène'} <MenuChevron />
      </span>
    </button>
  )
}
