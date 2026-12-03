/**
 * Création d'une scène (story 20.5, lot C) : document vide enregistré en brouillon sous un
 * id neutre. L'id ne vient jamais du titre et n'est pas réécrit au renommage.
 */
import * as documentsAPI from '../../../api/documents'

export const NEW_SCENE_TITLE = 'Nouvelle scène'

export const SCENE_ID_COLLISION_MESSAGE =
  'Deux identifiants de scène tirés au hasard étaient déjà pris. Réessayez.'

function randomHex(bytes: number): string {
  const values = new Uint8Array(bytes)
  crypto.getRandomValues(values)
  return Array.from(values, (v) => v.toString(16).padStart(2, '0')).join('')
}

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

/**
 * `PUT /documents/{id}` en `createOnly` ; un 409 (id déjà pris) tire un autre id, une
 * seule fois. Toute autre erreur est relancée telle quelle.
 */
export async function createScene(nextId: () => string = newSceneId): Promise<CreatedScene> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const documentId = nextId()
    try {
      await documentsAPI.putDocument(documentId, {
        document: { schemaVersion: '1.2.0', title: NEW_SCENE_TITLE, nodes: [] },
        revision: 1,
        validationMode: 'draft',
        createOnly: true,
      })
      return { documentId, title: NEW_SCENE_TITLE }
    } catch (error) {
      if (!isConflict(error)) throw error
    }
  }
  throw new Error(SCENE_ID_COLLISION_MESSAGE)
}
