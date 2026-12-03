/**
 * En-tête 48 px d'une scène ouverte (boards `Main` et `Graphe`) : marque, fil d'Ariane,
 * recherche qui ouvre la palette, pastille de compte.
 */
import { Link } from 'react-router-dom'
import { useCommandPaletteStore } from '../../../store/commandPaletteStore'
import {
  redesignAccent,
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignRadius,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import { AccountMenu } from '../../layout/AccountMenu'
import { SCENE_PATH } from './sceneRoute'

export function SceneHeader({ sceneTitle }: { sceneTitle: string | null }) {
  const openPalette = useCommandPaletteStore((s) => s.open)
  return (
    <header
      data-testid="scene-header"
      style={{
        height: 48,
        flex: 'none',
        boxSizing: 'border-box',
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr) 380px minmax(0, 1fr)',
        alignItems: 'center',
        gap: 20,
        padding: '0 20px',
        borderBottom: `1px solid ${redesignHairline.standard}`,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 20, minWidth: 0 }}>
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
        <nav
          aria-label="Fil d'Ariane"
          style={{ display: 'flex', alignItems: 'baseline', gap: 9, minWidth: 0 }}
        >
          <Link
            to={SCENE_PATH}
            style={{
              fontFamily: redesignFont.mono,
              fontSize: '10px',
              letterSpacing: '0.1em',
              color: redesignText.label,
              whiteSpace: 'nowrap',
              textDecoration: 'none',
            }}
          >
            TOUTES LES SCÈNES
          </Link>
          {sceneTitle && (
            <>
              <span aria-hidden style={{ color: redesignText.label }}>
                /
              </span>
              <span
                data-testid="scene-breadcrumb-title"
                aria-current="page"
                style={{
                  fontSize: '13px',
                  color: redesignText.strong,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {sceneTitle}
              </span>
            </>
          )}
        </nav>
      </div>
      <button
        type="button"
        onClick={openPalette}
        aria-keyshortcuts="Control+K"
        style={{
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
        Rechercher, aller à, demander…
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
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <AccountMenu variant="scene" />
      </div>
    </header>
  )
}
