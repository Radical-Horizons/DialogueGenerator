/**
 * Fiche de scène repliée (boards `Main` et `Ambiance`) : titre serif et ses commandes, puis
 * PNJ · PJ · LIEU · BRIEF en puces. En Pleine, filigrane du premier PNJ illustré.
 */
import { useLayoutEffect, useState, type ReactNode } from 'react'
import { gddImageKey } from '../../api/gddImages'
import { useSceneAmbiance } from '../../hooks/useSceneAmbiance'
import { useScenePhone } from '../../hooks/useSceneBinderLayout'
import { useGddImage, useGddImageIndex } from '../../store/gddImageStore'
import { redesignFont, redesignHairline, redesignSpacing, redesignText } from '../../theme/redesignTokens'
import type { SceneSheet } from '../../utils/sceneSheet'
import { DistributionChip, PlaceChip } from './SceneSheetChips'
import { SHEET_BAND_PADDING_X, chipMono, ellipsis } from './sceneStyles'
import { speakerColor } from './script/scriptModel'

const TITLE_ROW_GAP = 20

/** Largeur d'un élément, suivie par `ResizeObserver` ; `null` tant qu'il n'est pas mesuré. */
function useElementWidth(element: HTMLElement | null): number | null {
  const [width, setWidth] = useState<number | null>(null)
  useLayoutEffect(() => {
    if (!element) {
      setWidth(null)
      return
    }
    const measure = () => setWidth(element.getBoundingClientRect().width)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [element])
  return width
}

/** Couleur du Script pour les deux premiers PNJ ; au-delà, le gris des libellés manquerait de contraste. */
function chipColor(name: string, npcs: SceneSheet['npcs']): string | null {
  const color = speakerColor(name, npcs)
  return color === redesignText.label ? null : color
}

export function SceneSheetBand({ sheet, title, controls }: { sheet: SceneSheet; title: string; controls: ReactNode }) {
  const phone = useScenePhone()
  // Filigrane du bandeau (lot B) : celui du premier PNJ illustré ; Pleine seulement, jamais au téléphone.
  const imageIndex = useGddImageIndex(sheet.npcs.some((npc) => gddImageKey(npc.entryId) !== null))
  const filigraneEntryId =
    !phone && imageIndex
      ? (sheet.npcs.find((npc) => {
          const key = gddImageKey(npc.entryId)
          return key !== null && imageIndex[key] !== undefined
        })?.entryId ?? null)
      : null
  const filigrane = useGddImage(filigraneEntryId, 'filigrane')
  // Le filigrane s'arrête avant les commandes de la ligne de titre : posées sur l'image, elles
  // tombaient sous 4,5:1 (mesuré en 20.20 lot C : 2,1:1 en Nuit, 4,4:1 en Papier). Seul le titre,
  // gros texte (3:1), peut encore le croiser, comme sur le board.
  const [titleControls, setTitleControls] = useState<HTMLDivElement | null>(null)
  const controlsWidth = useElementWidth(filigrane ? titleControls : null)

  return (
    <>
      {filigrane && controlsWidth !== null ? (
        <img
          src={filigrane}
          alt=""
          width={260}
          height={56}
          decoding="async"
          data-testid="scene-sheet-filigrane"
          style={{
            position: 'absolute',
            right: SHEET_BAND_PADDING_X + controlsWidth + TITLE_ROW_GAP,
            top: 0,
            width: 260,
            height: 56,
            objectFit: 'cover',
            display: 'block',
            pointerEvents: 'none',
          }}
        />
      ) : null}
      <div
        style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'baseline',
          flexWrap: phone ? 'wrap' : 'nowrap',
          columnGap: TITLE_ROW_GAP,
          rowGap: redesignSpacing.xs,
          minWidth: 0,
        }}
      >
        <h1
          data-testid="scene-sheet-title"
          style={{
            ...ellipsis,
            flex: '1 1 auto',
            margin: 0,
            fontFamily: redesignFont.serif,
            fontWeight: 400,
            fontSize: phone ? '22px' : '30px',
            lineHeight: 1.12,
            color: redesignText.strong,
          }}
        >
          {title}
        </h1>
        <div
          ref={setTitleControls}
          data-testid="scene-sheet-title-controls"
          style={{ display: 'flex', alignItems: 'baseline', gap: redesignSpacing.md, flex: 'none' }}
        >
          {controls}
        </div>
      </div>
      <SceneSheetSummary sheet={sheet} />
    </>
  )
}

function SceneSheetSummary({ sheet }: { sheet: SceneSheet }) {
  const ambiance = useSceneAmbiance()
  const large = ambiance.shown
  const placeName = sheet.place?.name.trim() ? sheet.place.name : null
  const brief = sheet.brief.trim()
  return (
    <div
      data-testid="scene-sheet-summary"
      style={{
        position: 'relative',
        minWidth: 0,
        display: 'flex',
        alignItems: 'center',
        gap: redesignSpacing.sm,
        fontSize: '12.5px',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
      }}
    >
      <span
        role="group"
        aria-label="Distribution"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: redesignSpacing.sm,
          flex: '0 1 auto',
          minWidth: 0,
          overflow: 'hidden',
        }}
      >
        {sheet.npcs.map((npc, index) => (
          <DistributionChip
            key={`${index}:${npc.name}`}
            name={npc.name}
            entryId={npc.entryId}
            role="PNJ"
            color={chipColor(npc.name, sheet.npcs)}
            large={large}
          />
        ))}
        {sheet.npcs.length === 0 ? <span>PNJ à préciser</span> : null}
        {sheet.pc?.name ? (
          <DistributionChip name={sheet.pc.name} entryId={sheet.pc.entryId} role="PJ" color={null} large={large} />
        ) : (
          <span>PJ à préciser</span>
        )}
      </span>
      {placeName || large ? (
        <PlaceChip
          name={placeName}
          entryId={sheet.place?.entryId ?? null}
          tint={ambiance.tint}
          large={large}
          inferred={sheet.place?.inferred === true}
        />
      ) : (
        <span style={{ ...ellipsis, flex: '0 1 auto', color: redesignText.secondary }}>lieu à préciser</span>
      )}
      <span
        aria-hidden="true"
        style={{ width: 1, height: 16, flex: 'none', background: redesignHairline.strong }}
      />
      <span style={chipMono('0.1em')}>BRIEF</span>
      <span style={{ ...ellipsis, flex: '1 1 0', color: brief ? redesignText.secondary : redesignText.muted }}>
        {brief || 'sans brief'}
      </span>
    </div>
  )
}
