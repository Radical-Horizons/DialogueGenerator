/**
 * Barre de vue d'une scène (boards `Main` et `Graphe`) : SCRIPT · GRAPHE · JOUER, puis
 * l'emplacement où la vue active rend ↶ ↷ et Actions ▾. SCRIPT (20.6) pose son fil d'Ariane
 * après les onglets et « FIL ▾ » à droite sous 1280 px ; JOUER (20.24) son fil et ses outils ;
 * ÉDITER renvoie à la section Éditer de `/`, seulement avec le réglage « Ancien éditeur » (story
 * 20.15 ; GÉNÉRER est parti avec la page Générer, story 20.11 lot D). Vue Script (story 20.16) :
 * A− / A+ (taille des répliques, réglage d'apparence) et « Focus CTRL+\ ».
 * Au téléphone (story 20.18 lot A, board `Mobile`) : les onglets en grille de trois colonnes de
 * 42 px, puis une rangée de 44 px pour ↶ ↷, Actions ▾, le fil et ÉDITER (réglage « Ancien éditeur »
 * affiché seulement), qui défile seule.
 */
import { SCENE_TOUCH_TARGET_PX } from './binderStyles'
import type { CSSProperties } from 'react'
import { useAppearanceStore } from '../../../store/appearanceStore'
import { FONT_SIZE_MAX, FONT_SIZE_MIN } from '../../../utils/appearance'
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
}

const SCENE_VIEW_TABS: readonly ViewTab[] = [
  { id: 'script', label: 'SCRIPT', shortcut: 'Alt+1' },
  { id: 'graphe', label: 'GRAPHE', shortcut: 'Alt+2' },
  { id: 'jouer', label: 'JOUER', shortcut: 'Alt+3' },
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

const readingButtonStyle: CSSProperties = {
  width: 28,
  height: 28,
  boxSizing: 'border-box',
  padding: 0,
  borderRadius: 6,
  border: `1px solid ${redesignControl.border}`,
  background: 'transparent',
  color: redesignText.body,
  fontFamily: 'inherit',
  cursor: 'pointer',
}

/** A− / A+ et Focus (board `Main`) : la taille ne bouge pas à sa borne, le bouton est grisé. */
function ReadingTools({ focusActive, onToggleFocus }: { focusActive: boolean; onToggleFocus: () => void }) {
  const fontSize = useAppearanceStore((s) => s.appearance.fontSize)
  const step = useAppearanceStore((s) => s.stepFontSize)
  const atMin = fontSize <= FONT_SIZE_MIN
  const atMax = fontSize >= FONT_SIZE_MAX
  return (
    <div data-testid="scene-reading-tools" style={{ display: 'flex', alignItems: 'center', gap: 14, flex: 'none' }}>
      <div style={{ display: 'flex', gap: 5 }}>
        <button
          type="button"
          aria-label="Réduire le texte"
          title={`Réduire le texte (${fontSize} PX)`}
          disabled={atMin}
          onClick={() => step(-1)}
          style={{ ...readingButtonStyle, fontSize: '12px', opacity: atMin ? 0.4 : 1, cursor: atMin ? 'default' : 'pointer' }}
        >
          A−
        </button>
        <button
          type="button"
          aria-label="Agrandir le texte"
          title={`Agrandir le texte (${fontSize} PX)`}
          disabled={atMax}
          onClick={() => step(1)}
          style={{ ...readingButtonStyle, fontSize: '14px', opacity: atMax ? 0.4 : 1, cursor: atMax ? 'default' : 'pointer' }}
        >
          A+
        </button>
      </div>
      <button
        type="button"
        aria-pressed={focusActive}
        aria-keyshortcuts={'Control+\\'}
        onClick={onToggleFocus}
        style={{
          height: 28,
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          gap: 9,
          padding: '0 10px',
          borderRadius: 6,
          border: `1px solid ${redesignControl.border}`,
          background: focusActive ? redesignSurface.nodeHeader : 'transparent',
          color: redesignText.body,
          fontFamily: 'inherit',
          fontSize: '12.5px',
          whiteSpace: 'nowrap',
          cursor: 'pointer',
        }}
      >
        Focus
        <span style={{ fontFamily: redesignFont.mono, fontSize: '10px', letterSpacing: '0.05em', color: redesignText.label }}>
          {'CTRL+\\'}
        </span>
      </button>
    </div>
  )
}

export interface SceneViewBarProps {
  view: SceneView
  onSelectView: (view: SceneView) => void
  /** Reçoit l'élément où la vue active rend ses commandes (portail). */
  actionsSlotRef: (element: HTMLDivElement | null) => void
  /** Vues Script et Jouer : emplacement du fil d'Ariane, entre les onglets et ↶ ↷. */
  crumbSlotRef?: (element: HTMLDivElement | null) => void
  /** Vue Script : « FIL ▾ » ; vue Jouer : revenir, rejouer, ouvrir dans le script. Avant ÉDITER. */
  toolsSlotRef?: (element: HTMLDivElement | null) => void
  /** Lien ÉDITER vers la section Éditer de `/` : absent sans le réglage « Ancien éditeur ». */
  editHref?: string
  onOpenEdit?: () => void
  /** Sous 768 px : onglets en grille et rangée de commandes de 44 px qui défile (board `Mobile`). */
  compact?: boolean
  /** Vue Script : A− / A+ et Focus. */
  readingTools?: boolean
  focusActive?: boolean
  onToggleFocus?: () => void
}

export function SceneViewBar({
  view,
  onSelectView,
  actionsSlotRef,
  crumbSlotRef,
  toolsSlotRef,
  editHref,
  onOpenEdit,
  compact = false,
  readingTools = false,
  focusActive = false,
  onToggleFocus,
}: SceneViewBarProps) {
  if (compact) {
    return (
      <PhoneViewBar
        view={view}
        onSelectView={onSelectView}
        actionsSlotRef={actionsSlotRef}
        crumbSlotRef={crumbSlotRef}
        toolsSlotRef={toolsSlotRef}
        editHref={editHref}
        onOpenEdit={onOpenEdit}
      />
    )
  }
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
        padding: '0 40px',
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
          return (
            <button
              key={tab.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              aria-keyshortcuts={tab.shortcut}
              title={`${tab.label} (${tab.shortcut.toUpperCase()})`}
              onClick={() => onSelectView(tab.id)}
              style={{
                ...tabBase,
                borderLeft: index > 0 ? `1px solid ${redesignControl.border}` : 'none',
                background: active ? redesignSurface.nodeHeader : 'transparent',
                color: active ? redesignText.strong : redesignText.secondary,
                cursor: active ? 'default' : 'pointer',
              }}
            >
              {tab.label}
            </button>
          )
        })}
      </nav>
      {crumbSlotRef && (
        <div
          ref={crumbSlotRef}
          data-testid="scene-view-bar-crumb"
          // Jouer : le fil prend la place libre, les commandes et les outils gardent leur largeur.
          style={{ minWidth: 0, flex: view === 'jouer' ? '1 1 auto' : '0 1 auto', overflow: 'hidden' }}
        />
      )}
      <span aria-hidden style={{ flex: 'none', width: 1, height: 20, background: redesignHairline.strong }} />
      <div
        ref={actionsSlotRef}
        data-testid="scene-view-bar-actions"
        // L'emplacement prend la place libre, où la vue Graphe cale sa lentille à droite.
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          minWidth: 0,
          flex: view === 'jouer' ? 'none' : '1 1 auto',
        }}
      />
      {readingTools && onToggleFocus && <ReadingTools focusActive={focusActive} onToggleFocus={onToggleFocus} />}
      {toolsSlotRef && (
        <div ref={toolsSlotRef} data-testid="scene-view-bar-tools" style={{ display: 'flex', alignItems: 'center', flex: 'none' }} />
      )}
      {editHref && onOpenEdit && (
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
      )}
    </div>
  )
}

/**
 * Fil d'Ariane de la rangée du téléphone : de quoi lire « START › 0… ». Plus étroit, il se lisait
 * « S… », pris pour un bouton coupé (capture du lot A, réglage « Ancien éditeur » affiché).
 */
export const PHONE_CRUMB_MIN_WIDTH_PX = 64

/**
 * Barre de vue au téléphone (board `Mobile`). Dans la rangée de commandes, aucun bouton ne rétrécit
 * (`flex: none`) : trop long, l'ensemble défile au lieu de couper un libellé.
 */
function PhoneViewBar({
  view,
  onSelectView,
  actionsSlotRef,
  crumbSlotRef,
  toolsSlotRef,
  editHref,
  onOpenEdit,
}: Pick<
  SceneViewBarProps,
  'view' | 'onSelectView' | 'actionsSlotRef' | 'crumbSlotRef' | 'toolsSlotRef' | 'editHref' | 'onOpenEdit'
>) {
  return (
    <div
      data-testid="scene-view-bar"
      data-phone="true"
      style={{ flex: 'none', display: 'flex', flexDirection: 'column', borderBottom: `1px solid ${redesignHairline.standard}` }}
    >
      <div style={{ padding: '9px 14px' }}>
        <nav
          aria-label="Vue de la scène"
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr 1fr',
            border: `1px solid ${redesignControl.border}`,
            borderRadius: 6,
            overflow: 'hidden',
          }}
        >
          {SCENE_VIEW_TABS.map((tab, index) => {
            const active = tab.id === view
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                aria-keyshortcuts={tab.shortcut}
                onClick={() => onSelectView(tab.id)}
                style={{
                  ...tabBase,
                  height: SCENE_TOUCH_TARGET_PX - 2,
                  justifyContent: 'center',
                  padding: 0,
                  fontSize: '10.5px',
                  borderLeft: index > 0 ? `1px solid ${redesignControl.border}` : 'none',
                  background: active ? redesignSurface.nodeHeader : 'transparent',
                  color: active ? redesignText.strong : redesignText.secondary,
                  cursor: active ? 'default' : 'pointer',
                }}
              >
                {tab.label}
              </button>
            )
          })}
        </nav>
      </div>
      <div
        data-testid="scene-view-bar-row"
        style={{
          minHeight: SCENE_TOUCH_TARGET_PX,
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          padding: '0 14px',
          // Défiler coupe aussi les menus ancrés (Actions ▾) : seulement cette rangée, qui déborde.
          overflowX: 'auto',
          overflowY: 'hidden',
          borderTop: `1px solid ${redesignHairline.standard}`,
        }}
      >
        <div
          ref={actionsSlotRef}
          data-testid="scene-view-bar-actions"
          style={{ display: 'flex', alignItems: 'center', gap: 14, flex: 'none' }}
        />
        {crumbSlotRef && (
          // Jamais réduit à « S… » (story 20.18 lot B) : sous sa largeur minimale, la rangée défile.
          <div
            ref={crumbSlotRef}
            data-testid="scene-view-bar-crumb"
            style={{ minWidth: PHONE_CRUMB_MIN_WIDTH_PX, flex: `1 1 ${PHONE_CRUMB_MIN_WIDTH_PX}px`, overflow: 'hidden' }}
          />
        )}
        {!crumbSlotRef && <span style={{ flex: 1 }} />}
        {toolsSlotRef && (
          <div ref={toolsSlotRef} data-testid="scene-view-bar-tools" style={{ display: 'flex', alignItems: 'center', flex: 'none' }} />
        )}
        {editHref && onOpenEdit && (
          <a
            href={editHref}
            onClick={(event) => {
              event.preventDefault()
              onOpenEdit()
            }}
            style={{
              ...legacyLinkStyle,
              minHeight: SCENE_TOUCH_TARGET_PX,
              display: 'flex',
              alignItems: 'center',
              padding: '0 9px',
              flex: 'none',
            }}
            title="Ouvrir ce dialogue dans l'écran Éditer"
          >
            ÉDITER
          </a>
        )}
      </div>
    </div>
  )
}
