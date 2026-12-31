/**
 * En-tête 48 px d'une scène ouverte (boards `Main` et `Graphe`) : marque, fil d'Ariane,
 * recherche qui ouvre la palette, pastille de compte. Lot D : bouton « Classeur » en tête sous
 * 1024 px (tiroir), qui prend la place de la marque ; sous 768 px, la recherche se réduit à une icône.
 * Scène ouverte au téléphone (story 20.18 lot A, board `Mobile`) : ‹ vers l'Accueil, titre en serif,
 * recherche et ⋯ « Plus d'actions », qui ouvre le classeur ; tous à 44 × 44.
 */
import type { RefObject } from 'react'
import { Link } from 'react-router-dom'
import { selectIsGuest } from '../../../store/authSelectors'
import { useAuthStore } from '../../../store/authStore'
import { useCommandPaletteStore } from '../../../store/commandPaletteStore'
import {
  redesignAccent,
  redesignControl,
  redesignDim,
  redesignFont,
  redesignHairline,
  redesignRadius,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import { AccountMenu } from '../../layout/AccountMenu'
import { SCENE_PATH } from '../../../utils/sceneRoute'
import { SCENE_TOUCH_TARGET_PX } from './binderStyles'

export const SCENE_SEARCH_LABEL = 'Rechercher, aller à, demander…'
export const SCENE_SEARCH_GUEST_LABEL = 'Rechercher, aller à…'

export interface SceneHeaderProps {
  sceneTitle: string | null
  /** Sous 1024 px : ouvre le classeur en tiroir. */
  onOpenBinder?: () => void
  binderOpen?: boolean
  binderButtonRef?: RefObject<HTMLButtonElement>
  /** Sous 768 px. */
  compact?: boolean
  /** Mode Focus (story 20.16) : l'en-tête reste là, atténué à 0,4. */
  dimmed?: boolean
  /** Une scène est ouverte : au téléphone, l'en-tête du board `Mobile`. */
  sceneOpen?: boolean
}

/** En-tête d'une scène ouverte au téléphone (board `Mobile`) : 52 px, cibles de 44. */
function PhoneSceneHeader({
  sceneTitle,
  onOpenBinder,
  binderOpen,
  binderButtonRef,
}: Pick<SceneHeaderProps, 'sceneTitle' | 'onOpenBinder' | 'binderOpen' | 'binderButtonRef'>) {
  const square = {
    width: SCENE_TOUCH_TARGET_PX,
    height: SCENE_TOUCH_TARGET_PX,
    flex: 'none',
    boxSizing: 'border-box' as const,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 0,
    border: 'none',
    borderRadius: redesignRadius.control,
    background: 'transparent',
    color: redesignText.body,
    textDecoration: 'none',
    cursor: 'pointer',
  }
  return (
    <header
      data-testid="scene-header"
      data-phone="true"
      style={{
        height: 52,
        flex: 'none',
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        gap: 5,
        padding: '0 4px',
      }}
    >
      <Link to={SCENE_PATH} aria-label="Toutes les scènes" data-testid="scene-header-home" style={{ ...square, fontSize: '22px' }}>
        <span aria-hidden="true">‹</span>
      </Link>
      <h1
        data-testid="scene-breadcrumb-title"
        aria-current="page"
        style={{
          flex: 1,
          minWidth: 0,
          margin: 0,
          fontFamily: redesignFont.serif,
          fontWeight: 400,
          fontSize: '19px',
          lineHeight: 1.1,
          color: redesignText.strong,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {sceneTitle}
      </h1>
      <SceneSearchButton compact />
      {onOpenBinder && (
        <button
          ref={binderButtonRef}
          type="button"
          data-testid="scene-header-binder"
          aria-label="Plus d'actions"
          aria-expanded={binderOpen}
          aria-haspopup="dialog"
          onClick={onOpenBinder}
          style={{
            ...square,
            fontSize: '18px',
            background: binderOpen ? redesignSurface.nodeHeader : 'transparent',
          }}
        >
          <span aria-hidden="true">⋯</span>
        </button>
      )}
    </header>
  )
}

function SearchIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10.5 10.5 14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

/**
 * Champ d'en-tête qui ouvre la palette CTRL+K (scène et écran Fiches). Sans « demander »
 * avant 20.22 : la palette ne pose pas encore de question au GDD.
 */
export function SceneSearchButton({ compact = false }: { compact?: boolean }) {
  const openPalette = useCommandPaletteStore((s) => s.open)
  const label = useAuthStore(selectIsGuest) ? SCENE_SEARCH_GUEST_LABEL : SCENE_SEARCH_LABEL
  return compact ? (
    <button
      type="button"
      onClick={openPalette}
      aria-keyshortcuts="Control+K"
      aria-label={`${label} CTRL+K`}
      data-testid="scene-header-search"
      style={{
        width: SCENE_TOUCH_TARGET_PX,
        height: SCENE_TOUCH_TARGET_PX,
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 0,
        borderRadius: redesignRadius.control,
        border: `1px solid ${redesignControl.border}`,
        background: redesignSurface.panel,
        color: redesignText.secondary,
        cursor: 'pointer',
      }}
    >
      <SearchIcon />
    </button>
  ) : (
    <button
      type="button"
      onClick={openPalette}
      aria-keyshortcuts="Control+K"
      data-testid="scene-header-search"
      style={{
        minWidth: 0,
        overflow: 'hidden',
        whiteSpace: 'nowrap',
        gap: 9,
        height: 32,
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 12px',
        borderRadius: redesignRadius.control,
        border: `1px solid ${redesignControl.border}`,
        background: redesignSurface.panel,
        color: redesignText.muted,
        fontFamily: 'inherit',
        fontSize: '12.5px',
        cursor: 'pointer',
      }}
    >
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>
      <span
        style={{
          fontFamily: redesignFont.mono,
          fontSize: '10px',
          letterSpacing: '0.05em',
          color: redesignText.label,
        }}
      >
        CTRL+K
      </span>
    </button>
  )
}

export function SceneHeader({
  sceneTitle,
  onOpenBinder,
  binderOpen = false,
  binderButtonRef,
  compact = false,
  dimmed = false,
  sceneOpen = false,
}: SceneHeaderProps) {
  if (compact && sceneOpen) {
    return (
      <PhoneSceneHeader
        sceneTitle={sceneTitle}
        onOpenBinder={onOpenBinder}
        binderOpen={binderOpen}
        binderButtonRef={binderButtonRef}
      />
    )
  }
  // Sous 1024 px, le bouton « Classeur » prend la place : la marque s'efface, le fil se raccourcit.
  const shortCrumb = Boolean(onOpenBinder)
  return (
    <header
      data-testid="scene-header"
      style={{
        height: 48,
        flex: 'none',
        boxSizing: 'border-box',
        display: 'grid',
        gridTemplateColumns: compact
          ? 'minmax(0, 1fr) auto auto'
          : 'minmax(0, 1fr) minmax(0, clamp(240px, 27vw, 380px)) minmax(0, 1fr)',
        alignItems: 'center',
        gap: compact ? 9 : 20,
        padding: compact ? '0 14px' : '0 20px',
        borderBottom: `1px solid ${redesignHairline.standard}`,
        opacity: dimmed ? redesignDim.focusHeader : 1,
        transition: 'opacity var(--dg-motion-slow, 240ms) ease-out',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: compact ? 9 : 20, minWidth: 0, overflow: 'hidden' }}>
        {onOpenBinder && (
          <button
            ref={binderButtonRef}
            type="button"
            data-testid="scene-header-binder"
            aria-expanded={binderOpen}
            aria-haspopup="dialog"
            onClick={onOpenBinder}
            style={{
              height: SCENE_TOUCH_TARGET_PX,
              minWidth: SCENE_TOUCH_TARGET_PX,
              flex: 'none',
              boxSizing: 'border-box',
              padding: '0 9px',
              borderRadius: redesignRadius.control,
              border: `1px solid ${redesignControl.border}`,
              background: binderOpen ? redesignSurface.nodeHeader : 'transparent',
              color: redesignText.body,
              fontFamily: redesignFont.mono,
              fontSize: '10px',
              letterSpacing: '0.1em',
              cursor: 'pointer',
            }}
          >
            CLASSEUR
          </button>
        )}
        {!shortCrumb && (
        <span
          style={{
            fontFamily: redesignFont.serif,
            fontSize: '19px',
            lineHeight: 1,
            color: redesignText.strong,
            whiteSpace: 'nowrap',
          }}
        >
          Dialogue<span style={{ fontStyle: 'italic', color: redesignAccent.base }}>Generator</span>
        </span>
        )}
        <nav
          aria-label="Fil d'Ariane"
          style={{ display: 'flex', alignItems: 'baseline', gap: 9, minWidth: 0, overflow: 'hidden' }}
        >
          <Link
            to={SCENE_PATH}
            aria-label={shortCrumb ? 'TOUTES LES SCÈNES' : undefined}
            style={{
              fontFamily: redesignFont.mono,
              fontSize: '10px',
              letterSpacing: '0.1em',
              color: redesignText.label,
              // À l'étroit, l'étape d'avant se coupe avant le titre de la scène.
              flex: shortCrumb ? 'none' : '0 1000 auto',
              minWidth: shortCrumb ? undefined : 60,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              textDecoration: 'none',
            }}
          >
            {shortCrumb ? 'SCÈNES' : 'TOUTES LES SCÈNES'}
          </Link>
          {sceneTitle && (
            <>
              <span aria-hidden style={{ color: redesignText.label }}>
                /
              </span>
              <h1
                data-testid="scene-breadcrumb-title"
                aria-current="page"
                style={{
                  margin: 0,
                  fontWeight: 400,
                  lineHeight: 'inherit',
                  fontSize: '13px',
                  color: redesignText.strong,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {sceneTitle}
              </h1>
            </>
          )}
        </nav>
      </div>
      <SceneSearchButton compact={compact} />
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <AccountMenu />
      </div>
    </header>
  )
}
