/**
 * Fiche de scène repliée au téléphone (board `Mobile`) : un bouton de 44 px, visages, distribution
 * et lieu, qui déplie la fiche. Le titre est déjà dans l'en-tête ; le reste se lit déplié.
 */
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
  notice,
  buttonRef,
  onUnfold,
}: {
  sheet: SceneSheet
  /** Ce qui attend l'auteur dans la fiche (« 2 à vérifier ») ; prend la place de « fiche de scène ». */
  notice: string | null
  buttonRef: Ref<HTMLButtonElement>
  onUnfold: () => void
}) {
  const [firstNpc, ...otherNpcs] = sheet.npcs
  const placeName = sheet.place?.name.trim()
  const rest = [...otherNpcs.map((npc) => npc.name), sheet.pc?.name || 'PJ à préciser', placeName || 'lieu à préciser']
  return (
    <button
      ref={buttonRef}
      type="button"
      data-testid="scene-sheet-phone-band"
      aria-expanded={false}
      onClick={onUnfold}
      style={{
        width: '100%',
        height: SCENE_TOUCH_TARGET_PX,
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        gap: 9,
        padding: '0 14px',
        border: 'none',
        background: 'transparent',
        textAlign: 'left',
        fontFamily: 'inherit',
        cursor: 'pointer',
      }}
    >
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
        <span style={{ color: redesignText.body }}>{firstNpc?.name ?? 'PNJ à préciser'}</span>
        {` · ${rest.join(' · ')}`}
      </span>
      <span style={{ flex: 'none', fontSize: '12px', color: notice ? redesignAccent.text : redesignText.secondary }}>
        {`${notice ?? 'fiche de scène'} ▾`}
      </span>
    </button>
  )
}
