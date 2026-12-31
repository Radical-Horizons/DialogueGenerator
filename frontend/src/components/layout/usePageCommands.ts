/**
 * Palette CTRL+K et CTRL+, hors d'une scène : une seule liste de commandes et un seul branchement pour
 * tous les écrans, moins l'écran où l'on est déjà.
 */
import { useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useNewScene } from '../../hooks/useNewScene'
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts'
import { selectIsGuest } from '../../store/authSelectors'
import { useAuthStore } from '../../store/authStore'
import { useCommandPaletteStore, type PaletteCommand } from '../../store/commandPaletteStore'
import { SCENE_PATH } from '../../utils/sceneRoute'
import { SETTINGS_PATH, settingsHref } from '../../utils/settingsModel'
import { FICHES_PATH } from '../fiches/gddFichesModel'
import { PROFILES_PATH, profilesHref } from '../profiles/profilesModel'
import { USAGE_PATH } from './pagePaths'

export function usePageCommands(): PaletteCommand[] {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { canCreate, createNewScene } = useNewScene()

  return useMemo(() => {
    const home: PaletteCommand = { id: 'nav.scenes', label: 'Toutes les scènes', run: () => navigate(SCENE_PATH) }
    // Invité : les autres écrans demandent un compte.
    if (!canCreate) return [home]
    const screens: { path: string; command: PaletteCommand }[] = [
      { path: FICHES_PATH, command: { id: 'nav.fiches', label: 'Fiches du GDD', run: () => navigate(FICHES_PATH) } },
      { path: PROFILES_PATH, command: { id: 'nav.profiles', label: "Profils d'auteur", run: () => navigate(profilesHref()) } },
      { path: USAGE_PATH, command: { id: 'nav.usage', label: 'Usage et coûts', run: () => navigate(USAGE_PATH) } },
      {
        path: SETTINGS_PATH,
        command: { id: 'nav.settings', label: 'Réglages', shortcut: 'ctrl+,', run: () => navigate(settingsHref()) },
      },
    ]
    const list = screens.filter((screen) => screen.path !== pathname).map((screen) => screen.command)
    return [home, { id: 'scene.new', label: 'Nouvelle scène', shortcut: 'alt+n', run: () => void createNewScene() }, ...list]
  }, [canCreate, createNewScene, navigate, pathname])
}

export function usePageShortcuts(): void {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const isGuest = useAuthStore(selectIsGuest)
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const openPalette = useCommandPaletteStore((state) => state.open)
  useKeyboardShortcuts(
    [
      // Hors d'une scène, une sélection de texte n'a rien à réécrire : la palette s'ouvre quand même.
      { key: 'ctrl+k', handler: openPalette, description: 'Ouvrir la palette de commandes', enabled: isAuthenticated },
      {
        key: 'ctrl+,',
        handler: () => navigate(settingsHref()),
        description: 'Ouvrir les réglages',
        // Sur les Réglages, elle ramènerait à la première section.
        enabled: !isGuest && pathname !== SETTINGS_PATH,
      },
    ],
    [navigate, isGuest, isAuthenticated, openPalette, pathname],
  )
}
