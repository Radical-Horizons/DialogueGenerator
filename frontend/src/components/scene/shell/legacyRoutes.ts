/** Liens des anciennes pages vers la scène : même dialogue, dans la vue qui a repris sa fonction. */
import { SCENE_PATH, buildSceneHref, type SceneView } from '../../../utils/sceneRoute'

/** Accueil des scènes (`/scene` sans scène). */
export const SCENE_HOME_HREF = SCENE_PATH

/** La scène de ce dialogue si un dialogue est donné, sinon l'Accueil. */
export function legacySceneHref(dialogueFilename: string | null | undefined, view?: SceneView): string {
  return dialogueFilename ? buildSceneHref(dialogueFilename, view) : SCENE_HOME_HREF
}
