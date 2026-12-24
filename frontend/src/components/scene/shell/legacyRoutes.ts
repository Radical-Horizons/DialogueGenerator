/**
 * Anciennes routes et leur place dans la scène (story 20.5, lot C ; README § « où va chaque
 * fonction »). Chaque redirection s'active avec la story qui livre sa cible (`/graph-editor` :
 * 20.7, routes de `App.tsx` ; `/` sans section : 20.11, `DashboardRoute`). Les sections Éditer et
 * Graphe de `/` (20.15, `DashboardRoute`) redirigent sauf ancien éditeur affiché (réglage
 * « Ancien éditeur » de Réglages › Apparence).
 */
import { SCENE_PATH, buildSceneHref, type SceneView } from './sceneRoute'

export type LegacySceneTarget = { kind: 'view'; view: SceneView } | { kind: 'home' }

export interface LegacyRoute {
  /** Route ou onglet d'aujourd'hui. */
  route: string
  /** Où elle mène dans la scène. */
  target: LegacySceneTarget
  /** Story qui active la redirection. */
  redirectStory: string
  redirectActive: boolean
}

export const LEGACY_ROUTES: readonly LegacyRoute[] = [
  { route: '/graph-editor', target: { kind: 'home' }, redirectStory: '20.7', redirectActive: true },
  {
    route: '/graph-editor/:dialogueId',
    target: { kind: 'view', view: 'graphe' },
    redirectStory: '20.7',
    redirectActive: true,
  },
  { route: '/ (onglet Générer)', target: { kind: 'view', view: 'script' }, redirectStory: '20.11', redirectActive: true },
  {
    route: '/?section=edition (onglet Éditer)',
    target: { kind: 'view', view: 'script' },
    redirectStory: '20.15',
    redirectActive: true,
  },
  {
    route: '/?section=graph (onglet Graphe)',
    target: { kind: 'view', view: 'graphe' },
    redirectStory: '20.15',
    redirectActive: true,
  },
  { route: '/unity-dialogues', target: { kind: 'home' }, redirectStory: '20.26', redirectActive: true },
]

/** Accueil des scènes (`/scene` sans scène). */
export const SCENE_HOME_HREF = SCENE_PATH

/** Lien passerelle d'une ancienne page : la même scène si un dialogue est ouvert, sinon l'Accueil. */
export function legacySceneHref(dialogueFilename: string | null | undefined, view?: SceneView): string {
  return dialogueFilename ? buildSceneHref(dialogueFilename, view) : SCENE_HOME_HREF
}
