/**
 * Vues, tiroirs et fenêtres de la scène chargés à l'ouverture. Chacun attend dans son propre
 * `Suspense` (`lazyWithReload`) : la vue et le graphe restent montés pendant le téléchargement.
 */
import { lazyWithReload } from '../../../utils/lazyWithReload'
import { SceneLoading } from './SceneLoading'

export const GraphEditor = lazyWithReload(
  'graphe',
  () => import('../../graph/GraphEditor').then((m) => m.GraphEditor),
  <SceneLoading testId="graph-part-loading" />,
)
export const SceneSheetBar = lazyWithReload(
  'fiche-scene',
  () => import('../SceneSheetBar').then((m) => m.SceneSheetBar),
  null,
)
export const ScriptView = lazyWithReload(
  'script',
  () => import('../script/ScriptView').then((m) => m.ScriptView),
  <SceneLoading testId="script-part-loading" />,
)
export const PlayView = lazyWithReload(
  'jouer',
  () => import('../play/PlayView').then((m) => m.PlayView),
  <SceneLoading testId="play-part-loading" />,
)
export const SceneLotReview = lazyWithReload(
  'revue-lot',
  () => import('../lot/SceneLotReview').then((m) => m.SceneLotReview),
  <SceneLoading testId="review-part-loading" />,
)
export const SceneContextDrawer = lazyWithReload(
  'contexte',
  () => import('./SceneContextDrawer').then((m) => m.SceneContextDrawer),
  null,
)
export const SceneLotDrawer = lazyWithReload(
  'lot',
  () => import('../lot/SceneLotDrawer').then((m) => m.SceneLotDrawer),
  null,
)
export const DiscussionDrawer = lazyWithReload(
  'discussion',
  () => import('../discussion/DiscussionDrawer').then((m) => m.DiscussionDrawer),
  null,
)
export const VersionsDrawer = lazyWithReload(
  'versions-replique',
  () => import('../versions/VersionsDrawer').then((m) => m.VersionsDrawer),
  null,
)
export const SceneVersionsDrawer = lazyWithReload(
  'versions-scene',
  () => import('../versions/SceneVersionsDrawer').then((m) => m.SceneVersionsDrawer),
  null,
)
export const AskDrawer = lazyWithReload(
  'demander',
  () => import('../discussion/AskDrawer').then((m) => m.AskDrawer),
  null,
)
export const SceneFlagsWindow = lazyWithReload(
  'flags-scene',
  () => import('../SceneFlagsWindow').then((m) => m.SceneFlagsWindow),
  null,
)
export const RenameMechanicWindow = lazyWithReload(
  'renommer-mecanique',
  () => import('../mechanics/RenameMechanicWindow').then((m) => m.RenameMechanicWindow),
  null,
)

export const ReplyComparisonWindow = lazyWithReload(
  'comparer-repliques',
  () => import('../compare/ReplyComparisonWindow').then((m) => m.ReplyComparisonWindow),
  null,
)

/** Ce qu'une scène montre dès son ouverture. */
export async function preloadScene(): Promise<void> {
  await Promise.all([GraphEditor.preload(), SceneSheetBar.preload(), ScriptView.preload()])
}

/**
 * Le reste, une fois la scène ouverte : un tiroir s'ouvre sans attente, et un déploiement pendant
 * la séance ne le rend pas introuvable.
 */
export async function preloadSceneExtras(): Promise<void> {
  await Promise.all(
    [
      PlayView,
      SceneLotReview,
      SceneContextDrawer,
      SceneLotDrawer,
      DiscussionDrawer,
      VersionsDrawer,
      SceneVersionsDrawer,
      AskDrawer,
      SceneFlagsWindow,
      RenameMechanicWindow,
      ReplyComparisonWindow,
    ].map((part) => part.preload()),
  )
}
