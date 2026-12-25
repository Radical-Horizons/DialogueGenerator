/** Classeur et Accueil avec la liste entière des scènes, que l'enveloppe ne lit pas (`useSceneList`). */
import { SceneBinder, type SceneBinderProps } from './SceneBinder'
import { SceneHome, type SceneHomeProps } from './SceneHome'
import { useLoadedScenes } from './useSceneList'

export function SceneListBinder(props: Omit<SceneBinderProps, 'scenes'>) {
  return <SceneBinder {...props} scenes={useLoadedScenes()} />
}

export function SceneListHome(props: Omit<SceneHomeProps, 'scenes'>) {
  return <SceneHome {...props} scenes={useLoadedScenes()} />
}
