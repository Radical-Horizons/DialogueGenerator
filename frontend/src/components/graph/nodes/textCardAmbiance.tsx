/**
 * Médaillon du locuteur sur les cartes de la scène (story 20.20 lot C, board `Ambiance`) : 20 px au
 * palier « écrire » seulement, portrait de la fiche en Pleine, pastille d'initiales en Réduite,
 * rien en Aucune.
 *
 * La table des visages est calculée une fois par le canvas (`TextCardAmbianceProvider`) et
 * mémoïsée sur une clé texte : elle ne change pas quand un nœud change, sinon chaque frappe
 * re-rendrait toutes les cartes.
 */
import { useContext, useMemo, type ReactNode } from 'react'
import { useAmbianceLevel } from '../../../hooks/useSceneAmbiance'
import { useSceneSheet } from '../../../hooks/useSceneSheet'
import { redesignFont, redesignHairline, redesignText } from '../../../theme/redesignTokens'
import { entityInitials } from '../../../utils/entityInitials'
import { speakerKey } from '../../../utils/sceneSheet'
import type { AppearanceAmbiance } from '../../../utils/appearance'
import { GddPortrait } from '../../shared/GddPortrait'
import { pastilleColors, speakerEntryId } from '../../scene/script/scriptMarginModel'
import { speakerColor } from '../../scene/script/scriptModel'
import {
  NO_TEXT_CARD_AMBIANCE,
  TextCardAmbianceContext,
  type TextCardAmbiance,
  type TextCardSpeakerFace,
} from './textCardAmbianceContext'

export const TEXT_CARD_MEDALLION_SIZE = 20

type FaceRow = [string, TextCardSpeakerFace]

function faceOf(name: string, npcs: Parameters<typeof speakerColor>[1], entryId: string | null): TextCardSpeakerFace {
  const color = speakerColor(name, npcs)
  return {
    entryId,
    initials: entityInitials(name || '?'),
    ...pastilleColors(color === redesignText.label ? null : color),
  }
}

function useFaceRows(): FaceRow[] {
  const { sheet } = useSceneSheet()
  const rows: FaceRow[] = []
  for (const ref of [...sheet.npcs, ...(sheet.pc ? [sheet.pc] : [])]) {
    const key = speakerKey(ref.name)
    if (!key || rows.some(([seen]) => seen === key)) continue
    rows.push([key, faceOf(ref.name, sheet.npcs, speakerEntryId(ref.name, sheet))])
  }
  return rows
}

/** Posé par le canvas des cartes d'une scène (`GraphCanvas`). */
export function TextCardAmbianceProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const { level } = useAmbianceLevel()
  const rows = useFaceRows()
  const key = enabled ? JSON.stringify([level, rows]) : ''
  // Clé texte : une table identique garde la même valeur, quel que soit le nœud qui a changé.
  const value = useMemo<TextCardAmbiance>(() => {
    if (!key) return NO_TEXT_CARD_AMBIANCE
    const [lvl, table] = JSON.parse(key) as [AppearanceAmbiance, FaceRow[]]
    if (lvl === 'aucune') return NO_TEXT_CARD_AMBIANCE
    return { shown: true, portraits: lvl === 'pleine', speakers: new Map(table) }
  }, [key])
  return <TextCardAmbianceContext.Provider value={value}>{children}</TextCardAmbianceContext.Provider>
}

/**
 * Médaillon de 20 px avant le locuteur de l'en-tête. `margin: -2px 0` : l'en-tête garde sa ligne
 * de 16 px, donc ni `estimateTextCardHeight` ni la disposition ne bougent.
 */
export function TextCardMedallion({ speaker }: { speaker: string | undefined }) {
  const ambiance = useContext(TextCardAmbianceContext)
  if (!ambiance.shown) return null
  const name = (speaker ?? '').trim()
  const face = ambiance.speakers.get(speakerKey(name)) ?? faceOf(name || 'PNJ', [], null)
  const pastille = (
    <span
      aria-hidden="true"
      data-testid="text-card-medallion"
      data-face="initials"
      style={{
        width: TEXT_CARD_MEDALLION_SIZE,
        height: TEXT_CARD_MEDALLION_SIZE,
        flex: 'none',
        margin: '-2px 0',
        borderRadius: 99,
        background: face.background,
        color: face.color,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: redesignFont.mono,
        fontSize: '8px',
        lineHeight: 1,
        letterSpacing: 0,
        // Le fond relevé d'un locuteur hors des deux premiers PNJ est celui de l'en-tête : le filet le détache.
        boxShadow: `0 0 0 1px ${redesignHairline.chip}`,
      }}
    >
      {face.initials}
    </span>
  )
  if (!ambiance.portraits || !face.entryId) return pastille
  return (
    <GddPortrait
      entryId={face.entryId}
      size={TEXT_CARD_MEDALLION_SIZE}
      fallback={pastille}
      ariaHidden
      testId="text-card-medallion-portrait"
      style={{ margin: '-2px 0', boxShadow: `0 0 0 1px ${redesignHairline.chip}` }}
    />
  )
}
