/** Raccourcis clavier de la scène : palette, réglages, vues, lentille, tiroir Lot, aide « ? ». */
import { useKeyboardShortcuts } from '../../../hooks/useKeyboardShortcuts'
import { useDrawerStore } from '../../../store/drawerStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { useSceneStatusPopoverStore } from '../../../store/sceneStatusPopoverStore'
import { focusIsInTextEntry } from '../../../utils/keyboardTargets'
import { focusIsInModal } from '../../../utils/returnFocus'
import { openScenePaletteUnlessSelection } from '../palette/paletteCommands'
import { AVAILABLE_SCENE_VIEWS, type SceneView } from '../../../utils/sceneRoute'

/** Depuis un champ aussi, mais pas sous une fenêtre ouverte : la vue changerait derrière elle. */
function viewShortcutEnabled(view: SceneView): boolean {
  return AVAILABLE_SCENE_VIEWS.has(view) && !focusIsInModal()
}

/**
 * L (lentille, story 20.9 lot B) ne part ni d'un champ, ni d'un popover, d'un menu ou d'une liste
 * ouverts : dans ceux-là, la lettre appartient à ce qui a le focus.
 */
function lensShortcutAllowed(): boolean {
  if (focusIsInTextEntry()) return false
  if (useGraphViewStore.getState().mechanicsPopover) return false
  const el = document.activeElement as HTMLElement | null
  if (!el || el === document.body) return true
  if (el.getAttribute('aria-expanded') === 'true') return false
  return el.closest('[role="dialog"], [role="menu"], [role="listbox"], [role="combobox"]') === null
}

export interface SceneShortcutsOptions {
  view: SceneView
  switchView: (view: SceneView) => void
  /** Scène de l'adresse chargée dans le graphe. */
  sceneOpen: boolean
  isGuest: boolean
  openSettings: () => void
}

export function useSceneShortcuts({ view, switchView, sceneOpen, isGuest, openSettings }: SceneShortcutsOptions): void {
  useKeyboardShortcuts(
    [
      {
        key: 'ctrl+k',
        // Une sélection de texte reste à sa réécriture, servie avant (`rewriteRegistry.ts`).
        handler: openScenePaletteUnlessSelection,
        description: 'Ouvrir la palette de commandes',
      },
      {
        key: 'ctrl+,',
        handler: openSettings,
        description: 'Ouvrir les réglages',
        enabled: !isGuest,
      },
      {
        key: 'alt+1',
        handler: () => switchView('script'),
        description: 'Vue Script de la scène',
        enabled: () => viewShortcutEnabled('script'),
      },
      {
        key: 'alt+2',
        handler: () => switchView('graphe'),
        description: 'Vue Graphe de la scène',
        enabled: () => viewShortcutEnabled('graphe'),
      },
      {
        key: 'alt+3',
        handler: () => switchView('jouer'),
        description: 'Vue Jouer de la scène',
        enabled: () => viewShortcutEnabled('jouer'),
      },
      {
        key: 'l',
        handler: (event) => {
          if (!event.repeat) useGraphViewStore.getState().toggleSceneLens()
        },
        description: 'Lentille Technique (vue Graphe)',
        enabled: () => view === 'graphe' && sceneOpen && lensShortcutAllowed(),
      },
      {
        key: 'ctrl+shift+enter',
        handler: () => useDrawerStore.getState().toggleDrawer({ kind: 'lot' }),
        description: 'Générer en lot : ouvrir le tiroir Lot',
        enabled: () => useDrawerStore.getState().allowed.lot,
      },
      {
        // Story 20.14 : l'aide des raccourcis, hors d'un champ (le « ? » y reste un caractère).
        key: '?',
        handler: (event) => {
          if (event.repeat) return
          useDrawerStore.getState().closeDrawer()
          useSceneStatusPopoverStore.getState().toggle('shortcuts')
        },
        description: 'Afficher les raccourcis',
        enabled: () => sceneOpen && lensShortcutAllowed(),
        preventDefault: true,
      },
      {
        // Inscrit pour l'aide « ? RACCOURCIS » seulement : `useSceneFocus` le sert, lui, sur la
        // touche physique et depuis un champ, ce que le registre ne fait pas.
        key: 'ctrl+\\',
        handler: () => {},
        description: 'Mode Focus : classeur, fiche et fil masqués',
        enabled: false,
      },
    ],
    [openSettings, isGuest, switchView, view, sceneOpen],
  )
}
