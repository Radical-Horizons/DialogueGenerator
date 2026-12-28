/**
 * Groupe EXEMPLE de l'Accueil (story 11.4, board `Exemple`) : la scène livrée avec l'app, hors de la
 * liste, donc ni comptée, ni filtrée, ni sélectionnée. Grande carte quand il n'y a aucune scène ;
 * sous des scènes, une carte ou une ligne selon la vue. L'invité l'ouvre et la joue ; copier et
 * masquer demandent un compte.
 */
import type { CSSProperties, ReactNode } from 'react'
import { useToast } from '../../../../hooks/useToast'
import { COPYING_SCENE, useCopyScene } from '../../../../hooks/useCopyScene'
import { useSceneTargetHeight } from '../../../../hooks/useSceneBinderLayout'
import type { SceneHomeView } from '../../../../store/sceneHomeStore'
import { useSampleSceneStore } from '../../../../store/sampleSceneStore'
import {
  redesignAmbiance,
  redesignFont,
  redesignHairline,
  redesignSpeaker,
  redesignSurface,
  redesignText,
} from '../../../../theme/redesignTokens'
import type { SampleSceneListing, UnityDialogueMetadata } from '../../../../types/api'
import { placeTint, tintAccent, type HomeWashes, type TintKey } from '../../../../utils/sceneAmbiance'
import { buttonStyle, monoLabel } from '../../sceneStyles'
import { castInitials } from '../sceneHomeModel'
import type { CoverContext } from './homeTypes'
import { SceneGrid } from './SceneGrid'

const SAMPLE_SCENE_HIDDEN = 'Exemple masqué. Pour le réafficher : Réglages › Apparence.'

const CONTENT = 'Scène terminée : fiche de scène, réponses, un test à quatre issues et des fins.'

interface SampleLook {
  sample: SampleSceneListing
  tint: TintKey | null
  washes: HomeWashes | null
}

const accentOf = ({ tint, washes }: SampleLook) => (tint && washes ? tintAccent(tint) : redesignText.secondary)

function PlaceLabel({ look, style }: { look: SampleLook; style?: CSSProperties }) {
  const place = look.sample.place_name?.trim()
  if (!place) return null
  const accent = accentOf(look)
  return (
    <span style={{ ...monoLabel, display: 'flex', alignItems: 'center', gap: 7, color: accent, ...style }}>
      <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: 99, background: accent }} />
      {place.toLocaleUpperCase('fr')}
    </span>
  )
}

/** Couverture : initiales du PNJ dans un cercle pointillé, sur la teinte du lieu. */
function SampleCover({ look, size, style, children }: { look: SampleLook; size: number; style: CSSProperties; children?: ReactNode }) {
  const lead = look.sample.cast[0]
  return (
    <span
      style={{
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: look.washes?.resumeCover ?? redesignAmbiance.emptyCover,
        ...style,
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: size,
          height: size,
          boxSizing: 'border-box',
          border: `1px dashed ${accentOf(look)}`,
          borderRadius: 99,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: redesignFont.mono,
          fontSize: size >= 100 ? '21px' : '16px',
          color: accentOf(look),
        }}
      >
        {lead ? castInitials(lead.name) : '?'}
      </span>
      {children}
    </span>
  )
}

function CastInitials({ look }: { look: SampleLook }) {
  return (
    <span role="group" aria-label="Distribution" style={{ display: 'flex', gap: 9, flex: 'none' }}>
      {look.sample.cast.map((member, index) => (
        <span
          key={member.name}
          role="img"
          aria-label={`${member.name}, ${member.role === 'pc' ? 'PJ' : 'PNJ'}`}
          title={member.name}
          style={{
            width: 22,
            height: 22,
            borderRadius: 99,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontFamily: redesignFont.mono,
            fontSize: '9px',
            background: index === 0 ? redesignSpeaker.first : redesignSurface.nodeHeader,
            color: index === 0 ? redesignSpeaker.on : redesignText.strong,
          }}
        >
          {castInitials(member.name)}
        </span>
      ))}
    </span>
  )
}

function CopyButton({ sample, style }: { sample: SampleSceneListing; style?: CSSProperties }) {
  const { canCopy, copying, copyScene } = useCopyScene()
  const height = useSceneTargetHeight(30)
  if (!canCopy) return null
  return (
    <button
      type="button"
      data-testid="scene-home-sample-copy"
      disabled={copying}
      aria-busy={copying || undefined}
      onClick={() => void copyScene(sample.document_id)}
      style={{ ...buttonStyle, height, padding: '0 14px', color: redesignText.body, ...style }}
    >
      {copying ? COPYING_SCENE : 'Copier la scène'}
    </button>
  )
}

const titleStyle: CSSProperties = {
  margin: 0,
  fontFamily: redesignFont.serif,
  fontWeight: 400,
  lineHeight: 1.15,
  color: redesignText.strong,
}

/** Aucune scène : la grande carte, avec ce que l'exemple contient. */
function SampleHero({ look, compact, canWrite, onOpen }: { look: SampleLook; compact: boolean; canWrite: boolean; onOpen: () => void }) {
  const { sample, washes } = look
  const height = useSceneTargetHeight(30)
  const grow = compact ? { flex: 1 } : undefined
  return (
    <article
      style={{
        boxSizing: 'border-box',
        display: 'grid',
        ...(compact ? {} : { minHeight: 220, gridTemplateColumns: washes ? 'minmax(200px, 371px) minmax(0, 1fr)' : 'minmax(0, 1fr)' }),
        border: `1px solid ${redesignHairline.strong}`,
        borderRadius: 10,
        overflow: 'hidden',
        background: washes?.resume ?? redesignSurface.base,
      }}
    >
      {washes && (
        <SampleCover look={look} size={compact ? 64 : 100} style={compact ? { height: 110 } : {}}>
          {compact && <PlaceLabel look={look} style={{ position: 'absolute', left: 14, bottom: 9 }} />}
        </SampleCover>
      )}
      <div style={{ padding: compact ? 14 : 20, display: 'flex', flexDirection: 'column', gap: 9, minWidth: 0 }}>
        {!(compact && washes) && <PlaceLabel look={look} />}
        <h3 style={{ ...titleStyle, fontSize: compact ? '23px' : '28px' }}>{sample.title}</h3>
        <p style={{ margin: 0, maxWidth: 560, fontSize: '13px', lineHeight: 1.5, color: redesignText.body }}>
          {CONTENT} {canWrite ? 'À ouvrir, à jouer et à copier.' : 'À ouvrir et à jouer.'}
        </p>
        <span style={{ flex: 1 }} />
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 9 }}>
          {!compact && <CastInitials look={look} />}
          <span style={{ ...monoLabel, letterSpacing: '0.06em', color: redesignText.secondary, flex: '1 0 auto' }}>
            {sample.reply_count} RÉPLIQUES · {sample.ending_count} FINS · LECTURE SEULE
          </span>
          <span style={{ display: 'flex', gap: 9, ...(compact ? { flex: '1 0 100%' } : {}) }}>
            <CopyButton sample={sample} style={grow} />
            <button
              type="button"
              data-testid="scene-home-sample-open"
              onClick={onOpen}
              style={{ ...buttonStyle, height, padding: '0 14px', color: redesignText.body, ...grow }}
            >
              Ouvrir
            </button>
          </span>
        </div>
      </div>
    </article>
  )
}

/** Sous des scènes : toute la carte (ou la ligne) ouvre l'exemple, « Copier la scène » à part. */
function SampleCard({ look, view, onOpen }: { look: SampleLook; view: SceneHomeView; onOpen: () => void }) {
  const { sample } = look
  const covered = view === 'couvertures' && look.washes !== null
  return (
    <article
      style={{
        display: 'flex',
        flexDirection: 'column',
        ...(view === 'couvertures'
          ? { border: `1px solid ${redesignHairline.strong}`, borderRadius: 10, overflow: 'hidden' }
          : { borderBottom: `1px solid ${redesignHairline.standard}` }),
      }}
    >
      <button
        type="button"
        data-testid="scene-home-sample-open"
        onClick={onOpen}
        style={{
          display: 'block',
          width: '100%',
          padding: 0,
          border: 'none',
          borderRadius: 0,
          background: 'transparent',
          textAlign: 'left',
          fontFamily: 'inherit',
          color: 'inherit',
          cursor: 'pointer',
        }}
      >
        {covered && (
          <SampleCover look={look} size={64} style={{ height: 104 }}>
            <PlaceLabel look={look} style={{ position: 'absolute', left: 16, bottom: 10 }} />
          </SampleCover>
        )}
        <span style={{ display: 'block', padding: view === 'couvertures' ? '12px 16px 9px' : '9px 0 5px' }}>
          <span style={{ ...titleStyle, display: 'block', fontSize: '21px' }}>{sample.title}</span>
          <span
            style={{ display: 'block', marginTop: 5, fontFamily: redesignFont.serif, fontStyle: 'italic', fontSize: '15px', lineHeight: 1.45, color: redesignText.row }}
          >
            « {sample.excerpt} »
          </span>
        </span>
      </button>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 9,
          padding: view === 'couvertures' ? '0 16px 14px' : '0 0 14px',
        }}
      >
        <span style={{ ...monoLabel, letterSpacing: '0.06em', color: redesignText.secondary, flex: '1 0 auto' }}>
          {sample.reply_count} RÉPLIQUES · LECTURE SEULE
        </span>
        <CopyButton sample={sample} />
      </div>
    </article>
  )
}

/** « Masquer » part avec son groupe : le focus va à la scène voisine, pas à la page, où ↵ en reprendrait une. */
function focusNextToSample() {
  const scenes = document.querySelectorAll<HTMLElement>('[data-testid="scene-home-item"]')
  const target = scenes[scenes.length - 1] ?? document.querySelector<HTMLElement>('[data-testid="scene-home-new"]')
  target?.focus()
}

export function SampleScene({
  sample,
  alone,
  view,
  compact,
  canWrite,
  washesOf,
  onOpenScene,
}: {
  sample: SampleSceneListing
  /** Aucune scène à l'Accueil : la grande carte. */
  alone: boolean
  view: SceneHomeView
  compact: boolean
  canWrite: boolean
  washesOf: CoverContext['washesOf']
  onOpenScene: (scene: Pick<UnityDialogueMetadata, 'filename'>) => void
}) {
  const toast = useToast()
  const linkHeight = useSceneTargetHeight(24)
  const tint = placeTint({ name: sample.place_name ?? '', tint: sample.place_tint })
  const look: SampleLook = { sample, tint, washes: washesOf(tint) }
  const open = () => onOpenScene({ filename: sample.document_id })
  // En Couvertures, la grille des scènes laisse déjà cette marge.
  const listed = !alone && view === 'liste'
  return (
    <section aria-label="Exemple" data-testid="scene-home-sample" style={{ padding: listed ? '20px 0' : '0 0 20px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: alone && !compact ? 14 : 5 }}>
        <h2 style={{ ...monoLabel, margin: 0, fontWeight: 400, color: redesignText.secondary }}>EXEMPLE</h2>
        <span aria-hidden="true" style={{ flex: 1, height: 1, background: redesignHairline.strong }} />
        {canWrite && (
          <button
            type="button"
            data-testid="scene-home-sample-hide"
            className="dg-label-btn"
            onClick={() => {
              focusNextToSample()
              useSampleSceneStore.getState().setHidden(true)
              toast(SAMPLE_SCENE_HIDDEN, 'info')
            }}
            style={{ minHeight: linkHeight, padding: 0, border: 'none', background: 'transparent', fontSize: '12.5px' }}
          >
            Masquer
          </button>
        )}
      </div>
      {alone ? (
        <SampleHero look={look} compact={compact} canWrite={canWrite} onOpen={open} />
      ) : (
        <SceneGrid view={view} compact={compact} label="Exemple">
          <li>
            <SampleCard look={look} view={view} onOpen={open} />
          </li>
        </SceneGrid>
      )}
    </section>
  )
}
