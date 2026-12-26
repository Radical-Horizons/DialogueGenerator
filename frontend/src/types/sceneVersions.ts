/** Versions de la scène entière (story 10.5) : contrat de `GET/PATCH /documents/{id}/versions`. */

/**
 * Ce qui a remplacé l'état gardé ; `merge` et `conflict` : un enregistrement parti d'une version
 * dépassée, réuni sans perte ou avec un texte écrit des deux côtés ; `recovery` : la scène restée
 * ouverte pendant sa récupération ; `backup` : état ajouté depuis une archive (story 10.3).
 */
export type SceneVersionOrigin =
  | 'writing'
  | 'deletion'
  | 'lot'
  | 'rename'
  | 'restore'
  | 'merge'
  | 'conflict'
  | 'recovery'
  | 'backup'

/** Dernière modification d'un état ; `by` est nul si l'auteur est inconnu. */
export interface SceneVersionStamp {
  at: string
  by: string | null
}

export interface SceneVersionItem extends SceneVersionStamp {
  id: string
  origin: SceneVersionOrigin
  name: string | null
  replyCount: number
}

export interface SceneVersionList {
  current: SceneVersionStamp | null
  /** De la plus récente à la plus ancienne. */
  versions: SceneVersionItem[]
}

/** Contenu entier d'une version. */
export interface SceneVersionContent {
  document: Record<string, unknown>
  scene: Record<string, unknown> | null
  layout: Record<string, unknown> | null
}

export interface SceneVersionResponse extends SceneVersionContent {
  version: SceneVersionItem
}
