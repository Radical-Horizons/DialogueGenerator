/** Ce que la scène ouverte garde d'un enregistrement acquitté, quand l'auteur a écrit pendant l'envoi. */
import type { GraphState } from '../store/types/graphState'
import type { SavePayload } from './graphSavePayload'

type SceneHeader = Pick<
  GraphState,
  'document' | 'titleDirty' | 'dialogueFlagBindings' | 'flagsDirty' | 'scene' | 'sceneDirty'
>

/**
 * Titre ou répliques écrits pendant le PUT : la copie envoyée ne doit pas les écraser dans le
 * store, une réponse ajoutée ensuite reprojetterait le graphe depuis ce document en retard.
 * `current` : document ouvert à la réponse ; `snap` : l'état d'où l'envoi est parti.
 */
export function savedDocument(
  current: GraphState['document'],
  { snap, payload }: { snap: Pick<GraphState, 'document'>; payload: Pick<SavePayload, 'document'> },
): Record<string, unknown> {
  const isEditedSince = current?.nodes !== snap.document?.nodes && current?.nodes !== payload.document.nodes
  const saved = isEditedSince ? { ...payload.document, nodes: current?.nodes } : payload.document
  if (current?.title === snap.document?.title) return saved
  const next: Record<string, unknown> = { ...saved, title: current?.title }
  if (current?.title === undefined) delete next.title
  return next
}

/** Titre, fiche et flags envoyés ici et inchangés depuis : ils ne sont plus en attente. */
export function settledHeader(
  current: Omit<SceneHeader, 'titleDirty' | 'flagsDirty' | 'sceneDirty'>,
  snap: SceneHeader,
): Partial<Pick<GraphState, 'titleDirty' | 'flagsDirty' | 'sceneDirty'>> {
  return {
    ...(snap.titleDirty && current.document?.title === snap.document?.title ? { titleDirty: false } : {}),
    ...(snap.flagsDirty && current.dialogueFlagBindings === snap.dialogueFlagBindings ? { flagsDirty: false } : {}),
    ...(snap.sceneDirty && current.scene === snap.scene ? { sceneDirty: false } : {}),
  }
}
