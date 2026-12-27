/** Palette CTRL+K des pages de `MainLayout` (Usage, Administration, connexion) : aucune scène ouverte. */
import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import type { PaletteCommand } from '../../store/commandPaletteStore'
import { SCENE_PATH } from '../../utils/sceneRoute'
import { ScenePalette } from '../scene/palette/ScenePalette'
import { usePageCommands } from './usePageCommands'

export function PagePalette() {
  const navigate = useNavigate()
  const pageCommands = usePageCommands()
  const commands = useMemo<PaletteCommand[]>(
    // Ces pages n'ont pas de fil d'Ariane vers l'Accueil : la palette y mène.
    () => [{ id: 'nav.scenes', label: 'Toutes les scènes', run: () => navigate(SCENE_PATH) }, ...pageCommands],
    [navigate, pageCommands],
  )
  return <ScenePalette openSceneId={null} commands={commands} />
}
