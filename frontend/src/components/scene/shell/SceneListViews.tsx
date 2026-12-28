/** Classeur et Accueil avec la liste entière des scènes, que l'enveloppe ne lit pas (`useSceneList`). */
import { SceneBinder, type SceneBinderProps } from './SceneBinder'
import { SceneHome, type SceneHomeProps } from './SceneHome'
import { useLoadedSample, useLoadedScenes } from './useSceneList'

export function SceneListBinder(props: Omit<SceneBinderProps, 'scenes'>) {
  return <SceneBinder {...props} scenes={useLoadedScenes()} />
}

export function SceneListHome(props: Omit<SceneHomeProps, 'scenes' | 'sample'>) {
  return <SceneHome {...props} scenes={useLoadedScenes()} sample={useLoadedSample()} />
}
