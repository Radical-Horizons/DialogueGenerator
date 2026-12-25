import type { UnityDialogueMetadata } from '../../../../types/api'
import {
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignSurface,
  redesignText,
} from '../../../../theme/redesignTokens'
import { getDialogueDisplayTitle } from '../../../../utils/formatDialogueTitle'
import { tintAccent } from '../../../../utils/sceneAmbiance'
import { formatSceneLeftAt, type SceneResume } from '../../../../utils/sceneResume'
import { SceneCover } from '../SceneCover'
import { sceneCover } from '../sceneCoverModel'
import { sceneCardMeta, sceneCast, sceneExcerptView } from '../sceneHomeModel'
import { CastFaces } from './CastFaces'
import { monoMeta } from './homeStyles'
import type { CoverContext } from './homeTypes'
import { MetaParts } from './MetaParts'
import { withMonoDigits } from './withMonoDigits'

/**
 * Carte REPRENDRE de la vue Couvertures (board `Ambiance`, l. 225–259) : couverture de la scène à
 * gauche (sauf Aucune), lavis de la teinte du lieu, « REPRENDRE · LIEU », titre, extrait, visages,
 * position et comptes, « Reprendre ↵ ». Un seul bouton : tout le bloc reprend.
 */
export function ResumeCard({
  resume,
  scene,
  cover,
  onResume,
}: {
  resume: SceneResume
  scene: UnityDialogueMetadata
  cover: CoverContext
  onResume: () => void
}) {
  const leftAt = formatSceneLeftAt(resume.at)
  const data = sceneCover(scene, { level: cover.level, index: cover.index })
  const washes = cover.washesOf(data.tint)
  // Aucune : écran exact du board `Main`, ni point ni libellé teinté (les lavis sont nuls).
  const tint = washes ? data.tint : null
  const none = data.kind === 'none'
  const excerpt = sceneExcerptView(scene.excerpt)
  const { counts, tallies } = sceneCardMeta(scene)
  const cast = sceneCast(scene)
  const place = scene.place_name?.trim()
  return (
    <button
      type="button"
      data-testid="scene-home-resume"
      data-view="couvertures"
      data-tint={tint ?? undefined}
      onClick={onResume}
      aria-keyshortcuts="Enter"
      style={{
        width: '100%',
        height: 208,
        flex: 'none',
        boxSizing: 'border-box',
        display: 'grid',
        gridTemplateColumns: none ? 'minmax(0, 1fr)' : '370px minmax(0, 1fr)',
        padding: 0,
        border: `1px solid ${redesignHairline.strong}`,
        borderRadius: 10,
        overflow: 'hidden',
        background: washes?.resume ?? redesignSurface.base,
        color: 'inherit',
        fontFamily: 'inherit',
        textAlign: 'left',
        cursor: 'pointer',
      }}
    >
      {!none && <SceneCover cover={data} washes={washes} variant="resume" />}
      <span
        style={{
          padding: `20px 28px 18px ${none ? 28 : 12}px`,
          display: 'flex',
          flexDirection: 'column',
          gap: 9,
          minWidth: 0,
        }}
      >
        <span
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 9,
            fontFamily: redesignFont.mono,
            fontSize: '10px',
            letterSpacing: '0.12em',
            color: tint ? tintAccent(tint) : redesignText.secondary,
            whiteSpace: 'nowrap',
          }}
        >
          {tint && (
            <span
              aria-hidden="true"
              data-testid="scene-home-resume-dot"
              style={{ width: 6, height: 6, flex: 'none', borderRadius: 99, background: tintAccent(tint) }}
            />
          )}
          <span data-testid="scene-home-resume-label" style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
            REPRENDRE{place ? ` · ${place.toLocaleUpperCase('fr')}` : ''}
          </span>
          <span style={{ flex: 1 }} />
          {leftAt && <span style={{ color: redesignText.label, letterSpacing: '0.06em' }}>{leftAt}</span>}
        </span>
        <span
          style={{
            fontFamily: redesignFont.serif,
            fontSize: '28px',
            lineHeight: 1.1,
            color: redesignText.strong,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {getDialogueDisplayTitle(scene)}
        </span>
        {excerpt && (
          <span
            data-testid="scene-home-resume-excerpt"
            style={{
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
              fontStyle: 'italic',
              lineHeight: 1.45,
              ...(excerpt.kind === 'speech'
                ? { fontFamily: redesignFont.serif, fontSize: '16.5px', color: redesignText.row }
                : { fontSize: '13.5px', color: redesignText.secondary }),
            }}
          >
            {excerpt.kind === 'speech' ? `« ${excerpt.text} »` : excerpt.text}
          </span>
        )}
        <span style={{ flex: 1 }} />
        <span style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
          {cast.length > 0 && <CastFaces cast={cast} size={32} overlap={10} leadColors={cover.level !== 'pleine'} />}
          <span style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
            <span
              style={{
                fontSize: '13px',
                color: redesignText.row,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {withMonoDigits(resume.position)}
            </span>
            {counts.length + tallies.length > 0 && (
              <span style={{ ...monoMeta, lineHeight: 1.3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                <MetaParts parts={[...counts, ...tallies]} />
              </span>
            )}
          </span>
          <span style={{ flex: 1 }} />
          <span
            aria-hidden="true"
            style={{
              height: 34,
              flex: 'none',
              boxSizing: 'border-box',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 9,
              padding: '0 14px',
              border: `1px solid ${redesignControl.border}`,
              borderRadius: 6,
              color: redesignText.strong,
              fontSize: '13px',
            }}
          >
            Reprendre
            <span style={{ fontFamily: redesignFont.mono, fontSize: '10px', color: redesignText.label }}>↵</span>
          </span>
        </span>
      </span>
    </button>
  )
}
