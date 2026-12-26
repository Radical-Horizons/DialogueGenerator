import { useAmbianceLevel } from '../../hooks/useSceneAmbiance'
import { redesignFont, redesignHairline, redesignRadius, redesignText } from '../../theme/redesignTokens'
import type { GddFicheSummary } from '../../types/gddFiches'
import { GddImageButton } from '../shared/GddImageButton'
import { GddPortrait } from '../shared/GddPortrait'
import { fichesMonoLabel, notionToneColor } from './fichesStyles'
import { notionStateLabel, notionStateTone } from './gddFichesModel'

/** Type et état Notion, portrait, nom, épithète et autres noms de la fiche. */
export function FicheHeading({
  fiche,
  singular,
  aliases,
  canEditImage,
}: {
  fiche: GddFicheSummary
  singular: string
  aliases?: string | null
  canEditImage: boolean
}) {
  const imagesShown = useAmbianceLevel().level === 'pleine'
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap' }}>
        <span style={fichesMonoLabel}>
          {singular.toUpperCase()}
          {fiche.type ? ` · ${fiche.type.toUpperCase()}` : ''}
        </span>
        <span
          data-testid="fiche-notion-state"
          style={{
            height: 22,
            boxSizing: 'border-box',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 7,
            padding: '0 9px',
            borderRadius: redesignRadius.chip,
            border: `1px solid ${redesignHairline.chip}`,
            fontFamily: redesignFont.mono,
            fontSize: '10px',
            letterSpacing: '0.06em',
            color: redesignText.secondary,
          }}
        >
          <span aria-hidden="true" style={{ width: 5, height: 5, borderRadius: 99, background: notionToneColor(notionStateTone(fiche.notion_state)) }} />
          NOTION · {notionStateLabel(fiche.notion_state)}
        </span>
      </div>
      {imagesShown ? (
        <GddPortrait
          entryId={fiche.id}
          size={96}
          alt={fiche.name}
          fallback={null}
          testId="fiche-portrait"
          style={{ marginTop: 20, boxShadow: `0 0 0 1px ${redesignHairline.chip}` }}
        />
      ) : null}
      <h1
        style={{
          margin: '14px 0 0',
          fontFamily: redesignFont.serif,
          fontWeight: 400,
          fontSize: '46px',
          lineHeight: 1.05,
          color: redesignText.strong,
          overflowWrap: 'anywhere',
        }}
      >
        {fiche.name}
      </h1>
      {canEditImage ? (
        <div data-testid="fiche-image-actions" style={{ marginTop: 9 }}>
          <GddImageButton entryId={fiche.id} name={fiche.name} allowRemove />
        </div>
      ) : null}
      {fiche.epithet && (
        <p
          style={{
            margin: '9px 0 0',
            fontFamily: redesignFont.serif,
            fontStyle: 'italic',
            fontSize: '21px',
            lineHeight: 1.3,
            color: redesignText.secondary,
          }}
        >
          {fiche.epithet}
        </p>
      )}
      {aliases && (
        <p style={{ margin: '9px 0 0', fontSize: '13px', lineHeight: 1.55, color: redesignText.muted }}>
          Aussi appelé {aliases}.
        </p>
      )}
    </>
  )
}
