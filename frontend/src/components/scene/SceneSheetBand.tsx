/**
 * Fiche de scène repliée (boards `Main` et `Ambiance`) : titre serif et ses commandes, puis
 * PNJ · PJ · LIEU · BRIEF en puces. En Pleine, filigrane du premier PNJ illustré. Au téléphone,
 * c'est `SceneSheetPhoneBand`.
 */
import { useLayoutEffect, useState, type ReactNode } from 'react'
import { gddImageKey } from '../../api/gddImages'
import { useSceneAmbiance } from '../../hooks/useSceneAmbiance'
import { useGddImage, useGddImageIndex } from '../../store/gddImageStore'
import { redesignFont, redesignHairline, redesignSpacing, redesignText } from '../../theme/redesignTokens'
import type { SceneSheet } from '../../utils/sceneSheet'
import { DistributionChip, PlaceChip } from './SceneSheetChips'
import { SHEET_BAND_PADDING_X, chipMono, ellipsis } from './sceneStyles'
import { chipColor } from './script/scriptMarginModel'

const TITLE_ROW_GAP = 20

/**
 * Filigrane : cadrage du board `Ambiance` (287 × 112), réduit pour finir avant les libellés de la
 * ligne du brief. Aucun de ses bords ne tombe sur un bord du bandeau, sauf le haut : les trois
 * autres se fondent, sinon l'image paraît coupée. Le fondu finit à 97 % et `clipPath` ôte
 * la marge vide : à une densité d'écran de 1,25, la dernière colonne de l'image échappe au masque.
 */
const FILIGRANE_WIDTH = 184
const FILIGRANE_HEIGHT = 72
const FILIGRANE_OPACITY = 0.55
const FILIGRANE_FADE = [
  'linear-gradient(to right, transparent 0, #000 45%, #000 70%, transparent 97%)',
  'linear-gradient(to bottom, #000 55%, transparent 97%)',
].join(', ')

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

interface SummaryProps {
  sheet: SceneSheet
  /** Invité : ni brief, ni « à préciser ». */
  readerOnly: boolean
}

export function SceneSheetBand({
  sheet,
  title,
  controls,
  readerOnly,
}: SummaryProps & { title: string; controls: ReactNode }) {
  // Filigrane du bandeau (lot B) : celui du premier PNJ illustré ; Pleine seulement.
  const imageIndex = useGddImageIndex(sheet.npcs.some((npc) => gddImageKey(npc.entryId) !== null))
  const filigraneEntryId =
    imageIndex
      ? (sheet.npcs.find((npc) => {
          const key = gddImageKey(npc.entryId)
          return key !== null && imageIndex[key] !== undefined
        })?.entryId ?? null)
      : null
  const filigrane = useGddImage(filigraneEntryId, 'portrait')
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
          width={FILIGRANE_WIDTH}
          height={FILIGRANE_HEIGHT}
          decoding="async"
          data-testid="scene-sheet-filigrane"
          style={{
            position: 'absolute',
            right: SHEET_BAND_PADDING_X + controlsWidth + TITLE_ROW_GAP,
            top: 0,
            width: FILIGRANE_WIDTH,
            height: FILIGRANE_HEIGHT,
            objectFit: 'cover',
            // Le visage est dans le haut du portrait.
            objectPosition: '50% 25%',
            opacity: FILIGRANE_OPACITY,
            WebkitMaskImage: FILIGRANE_FADE,
            maskImage: FILIGRANE_FADE,
            WebkitMaskComposite: 'source-in',
            maskComposite: 'intersect',
            clipPath: 'inset(0 2px 2px 0)',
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
          columnGap: TITLE_ROW_GAP,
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
            fontSize: '30px',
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
      <SceneSheetSummary sheet={sheet} readerOnly={readerOnly} />
    </>
  )
}

function SceneSheetSummary({ sheet, readerOnly }: SummaryProps) {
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
        {sheet.npcs.length === 0 && !readerOnly ? <span>PNJ à préciser</span> : null}
        {sheet.pc?.name ? (
          <DistributionChip name={sheet.pc.name} entryId={sheet.pc.entryId} role="PJ" color={null} large={large} />
        ) : readerOnly ? null : (
          <span>PJ à préciser</span>
        )}
      </span>
      {placeName || (large && !readerOnly) ? (
        <PlaceChip
          name={placeName}
          entryId={sheet.place?.entryId ?? null}
          tint={ambiance.tint}
          large={large}
          inferred={sheet.place?.inferred === true}
        />
      ) : readerOnly ? null : (
        <span style={{ ...ellipsis, flex: '0 1 auto', color: redesignText.secondary }}>lieu à préciser</span>
      )}
      {!readerOnly && (
        <>
          <span
            aria-hidden="true"
            style={{ width: 1, height: 16, flex: 'none', background: redesignHairline.strong }}
          />
          <span style={chipMono('0.1em')}>BRIEF</span>
          <span style={{ ...ellipsis, flex: '1 1 0', color: brief ? redesignText.secondary : redesignText.muted }}>
            {brief || 'sans brief'}
          </span>
        </>
      )}
    </div>
  )
}
