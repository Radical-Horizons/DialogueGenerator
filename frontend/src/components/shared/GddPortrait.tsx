/**
 * Portrait rond d'une fiche du GDD (story 20.20 lot B, board `Ambiance`) : 28 px en puce, 20 px
 * dans la distribution de l'accueil, 26 et 34 px dans Jouer, 44 px en marge du Script, 96 px en tête de fiche. Tant que l'image n'est pas là
 * (Réduite, Aucune, sans image, en chargement), `fallback` — la pastille d'initiales de même
 * taille — garde la place : aucun saut de mise en page.
 */
import type { CSSProperties, ReactNode } from 'react'
import { useGddImage } from '../../store/gddImageStore'
import { redesignRadius } from '../../theme/redesignTokens'

export interface GddPortraitProps {
  entryId: string | null | undefined
  size: 20 | 26 | 28 | 30 | 32 | 34 | 44 | 96
  fallback: ReactNode
  /** Vide : image décorative (le nom est écrit à côté). */
  alt?: string
  /** Masqué aux lecteurs d'écran, comme la pastille qu'il remplace. */
  ariaHidden?: boolean
  /** Ombre ou anneau du board, marge de chevauchement. */
  style?: CSSProperties
  testId?: string
}

export function GddPortrait({
  entryId,
  size,
  fallback,
  alt = '',
  ariaHidden = false,
  style,
  testId = 'gdd-portrait',
}: GddPortraitProps) {
  const url = useGddImage(entryId, 'portrait')
  if (!url) return <>{fallback}</>
  return (
    <img
      src={url}
      alt={alt}
      aria-hidden={ariaHidden ? 'true' : undefined}
      width={size}
      height={size}
      decoding="async"
      data-testid={testId}
      style={{
        width: size,
        height: size,
        flex: 'none',
        borderRadius: redesignRadius.chip,
        objectFit: 'cover',
        display: 'block',
        ...style,
      }}
    />
  )
}
