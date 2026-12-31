/**
 * Création d'une scène (story 20.5, lot C) : document vide, ou fourni (arbre d'un essai A/B),
 * enregistré en brouillon sous un id neutre. L'id ne vient jamais du titre et n'est pas réécrit
 * au renommage.
 */
import * as documentsAPI from '../api/documents'
import { AuthorError } from '../types/errors'
import { UNITY_SCHEMA_VERSION } from './unitySchemaVersion'
import { randomHex } from './randomId'

export const NEW_SCENE_TITLE = 'Nouvelle scène'

export const SCENE_ID_COLLISION_MESSAGE =
  'Deux identifiants de scène tirés au hasard étaient déjà pris. Réessayer.'

/** `scene_` suivi de 8 chiffres hexadécimaux aléatoires. */
export function newSceneId(): string {
  return `scene_${randomHex(4)}`
}

function isConflict(error: unknown): boolean {
  return (error as { response?: { status?: number } } | null)?.response?.status === 409
}

export interface CreatedScene {
  documentId: string
  title: string
}

/** Contenu de départ ; absent : une scène vide au titre par défaut. */
export interface NewSceneSource {
  document?: Record<string, unknown>
  title?: string
}

/**
 * `PUT /documents/{id}` en `createOnly` ; un 409 (id déjà pris) tire un autre id, une
 * seule fois. Toute autre erreur est relancée telle quelle.
 */
export async function createScene({
  document,
  title = NEW_SCENE_TITLE,
  nextId = newSceneId,
}: NewSceneSource & { nextId?: () => string } = {}): Promise<CreatedScene> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const documentId = nextId()
    try {
      await documentsAPI.putDocument(documentId, {
        document: { schemaVersion: UNITY_SCHEMA_VERSION, nodes: [], ...document, title },
        revision: 1,
        validationMode: 'draft',
        createOnly: true,
      })
      return { documentId, title }
    } catch (error) {
      if (!isConflict(error)) throw error
    }
  }
  throw new AuthorError(SCENE_ID_COLLISION_MESSAGE)
}
