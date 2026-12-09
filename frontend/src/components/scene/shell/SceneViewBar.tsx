/**
 * Barre de vue d'une scène (boards `Main` et `Graphe`) : SCRIPT · GRAPHE · JOUER, puis
 * l'emplacement où la vue active rend ↶ ↷ et Actions ▾. SCRIPT (20.6) pose son fil d'Ariane
 * après les onglets et « FIL ▾ » à droite sous 1280 px ; JOUER n'existe pas encore ;
 * GÉNÉRER et ÉDITER renvoient provisoirement à `/` jusqu'à 20.11 et 20.15.
 */
import type { CSSProperties } from 'react'
import {
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import type { SceneView } from './sceneRoute'

interface ViewTab {
  id: SceneView
  label: string
  shortcut: string
  /** Raison affichée au survol tant que la vue n'existe pas. */
  pendingReason?: string
}

const SCENE_VIEW_TABS: readonly ViewTab[] = [
  { id: 'script', label: 'SCRIPT', shortcut: 'Alt+1' },
  { id: 'graphe', label: 'GRAPHE', shortcut: 'Alt+2' },
  { id: 'jouer', label: 'JOUER', shortcut: 'Alt+3', pendingReason: 'Vue Jouer : pas encore disponible.' },
]

const tabBase: CSSProperties = {
  height: 26,
  display: 'flex',
  alignItems: 'center',
  padding: '0 11px',
  border: 'none',
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.08em',
  background: 'transparent',
}

const legacyLinkStyle: CSSProperties = {
  textDecoration: 'none',
  padding: '0 2px',
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.08em',
  color: redesignText.secondary,
  whiteSpace: 'nowrap',
}

export interface SceneViewBarProps {
  view: SceneView
  onSelectView: (view: SceneView) => void
  /** Reçoit l'élément où la vue active rend ses commandes (portail). */
  actionsSlotRef: (element: HTMLDivElement | null) => void
  /** Vue Script : emplacement du fil d'Ariane, entre les onglets et ↶ ↷. */
  crumbSlotRef?: (element: HTMLDivElement | null) => void
  /** Vue Script : emplacement de « FIL ▾ », avant GÉNÉRER. */
  toolsSlotRef?: (element: HTMLDivElement | null) => void
  generateHref: string
  editHref: string
  onOpenGenerate: () => void
  onOpenEdit: () => void
  /** Sous 768 px : marges réduites ; la barre défile seule si elle déborde. */
  compact?: boolean
}

export function SceneViewBar({
  view,
  onSelectView,
  actionsSlotRef,
  crumbSlotRef,
  toolsSlotRef,
  generateHref,
  editHref,
  onOpenGenerate,
  onOpenEdit,
  compact = false,
}: SceneViewBarProps) {
  return (
    <div
      data-testid="scene-view-bar"
      style={{
        flex: 'none',
        height: 40,
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: compact ? '0 14px' : '0 40px',
        // Défiler coupe aussi les menus ancrés (Actions ▾) : seulement là où la barre déborde.
        overflowX: compact ? 'auto' : undefined,
        overflowY: compact ? 'hidden' : undefined,
        borderTop: `1px solid ${redesignHairline.standard}`,
        borderBottom: `1px solid ${redesignHairline.standard}`,
      }}
    >
      <nav
        aria-label="Vue de la scène"
        style={{
          display: 'flex',
          border: `1px solid ${redesignControl.border}`,
          borderRadius: 6,
          overflow: 'hidden',
          flex: 'none',
        }}
      >
        {SCENE_VIEW_TABS.map((tab, index) => {
          const active = tab.id === view
          const pending = Boolean(tab.pendingReason)
          return (
            <button
              key={tab.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              aria-disabled={pending || undefined}
              aria-keyshortcuts={tab.shortcut}
              title={tab.pendingReason ?? `${tab.label} (${tab.shortcut.toUpperCase()})`}
              onClick={() => {
                if (!pending) onSelectView(tab.id)
              }}
              style={{
                ...tabBase,
                borderLeft: index > 0 ? `1px solid ${redesignControl.border}` : 'none',
                background: active ? redesignSurface.nodeHeader : 'transparent',
                color: active ? redesignText.strong : pending ? redesignText.label : redesignText.secondary,
                opacity: pending ? 0.55 : 1,
                cursor: pending ? 'not-allowed' : active ? 'default' : 'pointer',
              }}
            >
              {tab.label}
            </button>
          )
        })}
      </nav>
      {crumbSlotRef && (
        <div ref={crumbSlotRef} data-testid="scene-view-bar-crumb" style={{ minWidth: 0, flex: '0 1 auto', overflow: 'hidden' }} />
      )}
      <span aria-hidden style={{ flex: 'none', width: 1, height: 20, background: redesignHairline.strong }} />
      <div
        ref={actionsSlotRef}
        data-testid="scene-view-bar-actions"
        // Étroite : les commandes gardent leur largeur et c'est la barre qui défile. Large :
        // l'emplacement prend la place libre, où la vue Graphe cale sa lentille à droite.
        style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0, flex: compact ? 'none' : '1 1 auto' }}
      />
      {compact && <span style={{ flex: 1 }} />}
      {toolsSlotRef && <div ref={toolsSlotRef} style={{ display: 'flex', alignItems: 'center', flex: 'none' }} />}
      <a
        href={generateHref}
        onClick={(event) => {
          event.preventDefault()
          onOpenGenerate()
        }}
        style={legacyLinkStyle}
        title="Ouvrir l'écran Générer (jusqu'à la génération dans la scène)"
      >
        GÉNÉRER
      </a>
      <a
        href={editHref}
        onClick={(event) => {
          event.preventDefault()
          onOpenEdit()
        }}
        style={legacyLinkStyle}
        title="Ouvrir ce dialogue dans l'écran Éditer"
      >
        ÉDITER
      </a>
    </div>
  )
}
