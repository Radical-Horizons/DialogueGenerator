/**
 * Commandes de la palette CTRL+K hors d'une scène : une seule liste pour Réglages, Profils, Fiches,
 * Usage et Administration, moins l'écran où l'on est déjà.
 */
import { useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useIsSceneWriter, useNewScene } from '../../hooks/useNewScene'
import type { PaletteCommand } from '../../store/commandPaletteStore'
import { SETTINGS_PATH, settingsHref } from '../../utils/settingsModel'
import { FICHES_PATH } from '../fiches/gddFichesModel'
import { PROFILES_PATH, profilesHref } from '../profiles/profilesModel'

const USAGE_PATH = '/usage'

export function usePageCommands(): PaletteCommand[] {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { canCreate, createNewScene } = useNewScene()
  const isWriter = useIsSceneWriter()

  return useMemo(() => {
    const screens: { path: string; command: PaletteCommand }[] = [
      { path: FICHES_PATH, command: { id: 'nav.fiches', label: 'Fiches du GDD', run: () => navigate(FICHES_PATH) } },
      { path: PROFILES_PATH, command: { id: 'nav.profiles', label: "Profils d'auteur", run: () => navigate(profilesHref()) } },
    ]
    if (isWriter) {
      screens.push(
        { path: USAGE_PATH, command: { id: 'nav.usage', label: 'Usage et coûts', run: () => navigate(USAGE_PATH) } },
        {
          path: SETTINGS_PATH,
          command: { id: 'nav.settings', label: 'Réglages', shortcut: 'ctrl+,', run: () => navigate(settingsHref()) },
        },
      )
    }
    const list = screens.filter((screen) => screen.path !== pathname).map((screen) => screen.command)
    return canCreate
      ? [{ id: 'scene.new', label: 'Nouvelle scène', shortcut: 'alt+n', run: () => void createNewScene() }, ...list]
      : list
  }, [canCreate, createNewScene, isWriter, navigate, pathname])
}
