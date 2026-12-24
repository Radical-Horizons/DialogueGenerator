import type { CSSProperties } from 'react'
import type { UnityDialogueMetadata } from '../../../../types/api'
import { redesignFont, redesignText } from '../../../../theme/redesignTokens'
import { sceneCardMeta, sceneCast, sceneExcerptView } from '../sceneHomeModel'
import { CastFaces } from './CastFaces'
import { monoMeta } from './homeStyles'
import { MetaParts } from './MetaParts'

const cardExcerptClamp: CSSProperties = {
  // Étiré à la rangée de 44 px, l'extrait laissait dépasser le haut de sa troisième ligne.
  alignSelf: 'start',
  display: '-webkit-box',
  WebkitLineClamp: 2,
  WebkitBoxOrient: 'vertical',
  overflow: 'hidden',
  fontStyle: 'italic',
  lineHeight: 1.45,
}

/** Corps d'une carte (board `Ambiance`, l. 288–301) : titre, extrait, visages et comptes, méta. */
export function SceneCardBody({
  scene,
  title,
  inset,
}: {
  scene: UnityDialogueMetadata
  title: string
  /** Sans couverture (Aucune), case et « ⋯ » se posent sur le corps : il leur laisse la place. */
  inset: { left: number; right: number } | null
}) {
  const excerpt = sceneExcerptView(scene.excerpt)
  const { counts, tallies, modified } = sceneCardMeta(scene)
  const rest = [...tallies, ...modified]
  const cast = sceneCast(scene)
  return (
    <span
      style={{
        padding: inset ? `12px ${inset.right}px 16px ${inset.left}px` : '12px 16px 16px',
        display: 'grid',
        gridTemplateRows: '26px 44px 32px 14px',
        rowGap: 8,
        minWidth: 0,
      }}
    >
      <span
        data-testid="scene-home-title"
        style={{
          fontFamily: redesignFont.serif,
          fontSize: '21px',
          lineHeight: 1.15,
          color: redesignText.strong,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {title}
      </span>
      {excerpt?.kind === 'speech' ? (
        <span
          data-testid="scene-home-excerpt"
          data-kind="speech"
          style={{ ...cardExcerptClamp, fontFamily: redesignFont.serif, fontSize: '15px', color: redesignText.row }}
        >
          « {excerpt.text} »
        </span>
      ) : excerpt?.kind === 'narration' ? (
        <span
          data-testid="scene-home-excerpt"
          data-kind="narration"
          style={{ ...cardExcerptClamp, fontSize: '13px', color: redesignText.secondary }}
        >
          {excerpt.text}
        </span>
      ) : (
        <span />
      )}
      <span style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
        {cast.length > 0 && <CastFaces cast={cast} size={30} overlap={6} />}
        {counts.length > 0 && (
          <span data-testid="scene-home-counts" style={{ ...monoMeta, lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden' }}>
            <MetaParts parts={counts} />
          </span>
        )}
      </span>
      <span
        data-testid="scene-home-meta"
        style={{ ...monoMeta, lineHeight: 1.4, color: redesignText.label, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
      >
        <MetaParts parts={rest} />
      </span>
    </span>
  )
}
