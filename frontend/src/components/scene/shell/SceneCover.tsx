/**
 * Couverture d'une scène à l'accueil (story 20.20 lot C, board `Ambiance`, écran `accueil`) :
 * bloc de 150 px d'une carte, ou 370 × 208 de la carte REPRENDRE. Illustration avec son fondu,
 * portrait de 96 px ou initiales, sur la teinte du lieu (fond vide sans lieu).
 *
 * L'image n'est demandée qu'une fois le bloc à l'écran (`IntersectionObserver` ; absent, le bloc
 * est tenu pour visible). Tant qu'elle n'est pas là, les initiales gardent la place : aucun saut.
 */
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { useGddImage } from '../../../store/gddImageStore'
import {
  redesignAmbiance,
  redesignFont,
  redesignHairline,
  redesignSpeaker,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import { tintAccent, type HomeWashes } from '../../../utils/sceneAmbiance'
import type { SceneCover as SceneCoverData } from './sceneCoverModel'

export const SCENE_COVER_HEIGHT = 150
export const RESUME_COVER_WIDTH = 370
export const RESUME_COVER_HEIGHT = 208

/** Vrai dès que l'élément a croisé la fenêtre ; reste vrai ensuite (l'image chargée ne repart pas). */
function useSeenOnScreen(): [RefObject<HTMLSpanElement>, boolean] {
  const ref = useRef<HTMLSpanElement>(null)
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    if (seen) return
    const el = ref.current
    if (!el) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setSeen(true)
          observer.disconnect()
        }
      },
      { rootMargin: '200px' },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [seen])
  return [ref, seen]
}

export interface SceneCoverProps {
  cover: SceneCoverData
  /** Lavis de la teinte du lieu ; `null` sans lieu. */
  washes: HomeWashes | null
  variant: 'card' | 'resume'
}

export function SceneCover({ cover, washes, variant }: SceneCoverProps) {
  const [ref, seen] = useSeenOnScreen()
  const resume = variant === 'resume'
  const wanted = seen ? cover.entryId : null
  const illustration = useGddImage(cover.kind === 'illustration' ? wanted : null, 'cover')
  const portrait = useGddImage(cover.kind === 'portrait' ? wanted : null, 'portrait')
  const tinted = washes !== null

  const background = washes ? (resume ? washes.resumeCover : washes.cover) : redesignAmbiance.emptyCover
  const lift: CSSProperties = resume ? {} : { marginTop: -14 }

  let figure
  if (illustration) {
    figure = (
      <>
        <img
          src={illustration}
          alt={cover.alt}
          width={resume ? RESUME_COVER_WIDTH : 960}
          height={resume ? RESUME_COVER_HEIGHT : 540}
          decoding="async"
          data-testid="scene-cover-illustration"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            objectPosition: resume ? '55% 30%' : '50% 30%',
            display: 'block',
          }}
        />
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            background: resume ? redesignAmbiance.coverFadeRight : redesignAmbiance.coverFadeDown,
          }}
        />
      </>
    )
  } else if (portrait) {
    figure = (
      <img
        src={portrait}
        alt={cover.alt}
        width={96}
        height={96}
        decoding="async"
        data-testid="scene-cover-portrait"
        style={{
          width: 96,
          height: 96,
          ...lift,
          borderRadius: 99,
          objectFit: 'cover',
          boxShadow: `0 0 0 1px ${redesignHairline.chip}, 0 0 0 7px ${washes?.portraitRing ?? 'transparent'}`,
        }}
      />
    )
  } else {
    // Carte REPRENDRE réduite : la pastille du locuteur (`t.spk`) ; carte : le fond relevé.
    const speakerFill = resume && tinted
    figure = (
      <span
        aria-hidden="true"
        data-testid="scene-cover-initials"
        data-dashed={cover.dashed || undefined}
        style={{
          width: 96,
          height: 96,
          ...lift,
          boxSizing: 'border-box',
          borderRadius: 99,
          border: cover.dashed ? `1px dashed ${redesignAmbiance.dashed}` : 'none',
          background: cover.dashed ? 'transparent' : speakerFill ? redesignSpeaker.first : redesignSurface.nodeHeader,
          color: cover.dashed ? redesignText.secondary : speakerFill ? redesignSpeaker.on : redesignText.body,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: redesignFont.mono,
          fontSize: resume ? '20px' : '18px',
          letterSpacing: resume ? '0.04em' : '0.06em',
          boxShadow: washes ? `0 0 0 7px ${washes.initialsRing}` : 'none',
        }}
      >
        {cover.initials}
      </span>
    )
  }

  // `span` : la couverture d'une carte vit dans le bouton qui ouvre la scène.
  return (
    <span
      ref={ref}
      data-testid="scene-cover"
      data-kind={cover.kind}
      data-tint={cover.tint ?? undefined}
      style={{
        position: 'relative',
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background,
        ...(resume ? { width: RESUME_COVER_WIDTH, height: RESUME_COVER_HEIGHT } : { height: SCENE_COVER_HEIGHT }),
      }}
    >
      {figure}
      {!resume && cover.label && (
        <span
          data-testid="scene-cover-label"
          style={{
            position: 'absolute',
            left: 16,
            bottom: 10,
            display: 'flex',
            alignItems: 'center',
            gap: 7,
            fontFamily: redesignFont.mono,
            fontSize: '10px',
            letterSpacing: '0.12em',
            color: cover.tint ? tintAccent(cover.tint) : redesignText.secondary,
          }}
        >
          {cover.tint && (
            <span
              aria-hidden="true"
              style={{ width: 6, height: 6, borderRadius: 99, background: tintAccent(cover.tint) }}
            />
          )}
          {cover.label}
        </span>
      )}
    </span>
  )
}
