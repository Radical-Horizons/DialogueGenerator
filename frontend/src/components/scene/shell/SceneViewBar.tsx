/**
 * Barre de vue d'une scène (boards `Main` et `Graphe`) : SCRIPT · GRAPHE · JOUER, puis
 * l'emplacement où la vue active rend ↶ ↷ et Actions ▾. SCRIPT (20.6) pose son fil d'Ariane
 * après les onglets et « FIL ▾ » à droite sous 1280 px ; JOUER (20.24) son fil et ses outils.
 * Vue Script (story 20.16) : A− / A+ (taille des répliques, réglage d'apparence) et « Focus CTRL+\ ».
 * Sous 1024 px et au doigt, les commandes font 44 px et la barre 52.
 * Au téléphone (story 20.18 lot A, board `Mobile`) : les onglets en grille de trois colonnes de
 * 42 px, puis une rangée de 44 px pour ↶ ↷, Actions ▾ et le fil, qui défile seule.
 */
import { SCENE_TOUCH_TARGET_PX } from './binderStyles'
import type { CSSProperties } from 'react'
import { useSceneTargetHeight, useSceneTouchTargets } from '../../../hooks/useSceneBinderLayout'
import { useAppearanceStore } from '../../../store/appearanceStore'
import { FONT_SIZE_MAX, FONT_SIZE_MIN } from '../../../utils/appearance'
import {
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import type { SceneView } from '../../../utils/sceneRoute'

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
  display: 'flex',
  alignItems: 'center',
  padding: '0 11px',
  border: 'none',
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.08em',
  background: 'transparent',
}

const readingButtonStyle = (size: number): CSSProperties => ({
  width: size,
  height: size,
  boxSizing: 'border-box',
  padding: 0,
  borderRadius: 6,
  border: `1px solid ${redesignControl.border}`,
  background: 'transparent',
  color: redesignText.body,
  fontFamily: 'inherit',
  cursor: 'pointer',
})

/** A− / A+ et Focus (board `Main`) : la taille ne bouge pas à sa borne, le bouton est grisé. */
function ReadingTools({ focusActive, onToggleFocus }: { focusActive: boolean; onToggleFocus: () => void }) {
  const fontSize = useAppearanceStore((s) => s.appearance.fontSize)
  const step = useAppearanceStore((s) => s.stepFontSize)
  const touch = useSceneTouchTargets()
  const size = useSceneTargetHeight(28)
  const atMin = fontSize <= FONT_SIZE_MIN
  const atMax = fontSize >= FONT_SIZE_MAX
  return (
    <div data-testid="scene-reading-tools" style={{ display: 'flex', alignItems: 'center', gap: 14, flex: 'none' }}>
      <div style={{ display: 'flex', gap: 5 }}>
        <button
          type="button"
          aria-label={`Réduire le texte (${fontSize} PX)`}
          aria-disabled={atMin || undefined}
          onClick={() => !atMin && step(-1)}
          style={{ ...readingButtonStyle(size), fontSize: '12px', opacity: atMin ? 0.4 : 1, cursor: atMin ? 'default' : 'pointer' }}
        >
          <span className="dg-glyph" data-glyph="A−" />
        </button>
        <button
          type="button"
          aria-label={`Agrandir le texte (${fontSize} PX)`}
          aria-disabled={atMax || undefined}
          onClick={() => !atMax && step(1)}
          style={{ ...readingButtonStyle(size), fontSize: '14px', opacity: atMax ? 0.4 : 1, cursor: atMax ? 'default' : 'pointer' }}
        >
          <span className="dg-glyph" data-glyph="A+" />
        </button>
      </div>
      <button
        type="button"
        aria-pressed={focusActive}
        aria-keyshortcuts={'Control+\\'}
        onClick={onToggleFocus}
        style={{
          height: size,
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
        {!touch && (
          <span style={{ fontFamily: redesignFont.mono, fontSize: '10px', letterSpacing: '0.05em', color: redesignText.label }}>
            {'CTRL+\\'}
          </span>
        )}
      </button>
    </div>
  )
}

export interface SceneViewBarProps {
  view: SceneView
  onSelectView: (view: SceneView) => void
  /** Reçoit l'élément où la vue active rend ses commandes (portail). */
  actionsSlotRef: (element: HTMLDivElement | null) => void
  /** Faux pour l'invité, sans Actions ▾ : ni filet, ni rangée vide au téléphone. */
  withActions?: boolean
  /** Vues Script et Jouer : emplacement du fil d'Ariane, entre les onglets et ↶ ↷. */
  crumbSlotRef?: (element: HTMLDivElement | null) => void
  /** Vue Script : « FIL ▾ » ; vue Jouer : revenir, rejouer, ouvrir dans le script. */
  toolsSlotRef?: (element: HTMLDivElement | null) => void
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
  withActions = true,
  crumbSlotRef,
  toolsSlotRef,
  compact = false,
  readingTools = false,
  focusActive = false,
  onToggleFocus,
}: SceneViewBarProps) {
  const touch = useSceneTouchTargets()
  const tabHeight = useSceneTargetHeight(28) - 2
  if (compact) {
    return (
      <PhoneViewBar
        view={view}
        onSelectView={onSelectView}
        actionsSlotRef={actionsSlotRef}
        withActions={withActions}
        crumbSlotRef={crumbSlotRef}
        toolsSlotRef={toolsSlotRef}
      />
    )
  }
  return (
    <div
      data-testid="scene-view-bar"
      style={{
        flex: 'none',
        height: touch ? 52 : 40,
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: touch ? '0 20px' : '0 40px',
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
                height: tabHeight,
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
      {(withActions || view === 'jouer') && (
        <span aria-hidden style={{ flex: 'none', width: 1, height: 20, background: redesignHairline.strong }} />
      )}
      <div
        ref={actionsSlotRef}
        data-testid="scene-view-bar-actions"
        // L'emplacement prend la place libre, où la vue Graphe cale sa lentille à droite. En Script,
        // c'est le fil qui cède : rétréci, « Actions ▾ » passait sous « A− ».
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          minWidth: 0,
          flex: view === 'jouer' ? 'none' : view === 'script' ? '1 0 auto' : '1 1 auto',
        }}
      />
      {readingTools && onToggleFocus && <ReadingTools focusActive={focusActive} onToggleFocus={onToggleFocus} />}
      {toolsSlotRef && (
        <div ref={toolsSlotRef} data-testid="scene-view-bar-tools" style={{ display: 'flex', alignItems: 'center', flex: 'none' }} />
      )}
    </div>
  )
}

/**
 * Fil d'Ariane de la rangée du téléphone : de quoi lire « START › 0… ». Plus étroit, il se lisait
 * « S… », pris pour un bouton coupé.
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
  withActions,
  crumbSlotRef,
  toolsSlotRef,
}: Pick<
  SceneViewBarProps,
  'view' | 'onSelectView' | 'actionsSlotRef' | 'withActions' | 'crumbSlotRef' | 'toolsSlotRef'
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
      {(withActions || crumbSlotRef) && (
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
        </div>
      )}
    </div>
  )
}
