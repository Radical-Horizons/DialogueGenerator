/**
 * ALT+N (nouvelle scène, story 20.5 lot C), monté sur toutes les pages protégées. La touche
 * physique fait foi (`event.code === 'KeyN'`) ; sans effet pour l'invité.
 */
import { useKeyboardShortcuts } from '../../../hooks/useKeyboardShortcuts'
import { useNewScene } from '../../../hooks/useNewScene'

export function NewSceneShortcut() {
  const { canCreate, createNewScene } = useNewScene()

  useKeyboardShortcuts(
    [
      {
        key: 'alt+n',
        // Touche maintenue : une seule scène, pas une par répétition automatique.
        handler: (event) => {
          if (!event.repeat) void createNewScene()
        },
        description: 'Nouvelle scène',
        enabled: canCreate,
      },
    ],
    [canCreate, createNewScene],
  )

  return null
}
