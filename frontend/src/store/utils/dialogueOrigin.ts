/**
 * Dialogue auquel appartient une demande asynchrone. Les ids de nœuds se répètent d'un
 * dialogue à l'autre : une réponse ne s'applique jamais à un autre que le sien.
 */
import type { GraphState } from '../types/graphState'
import { dialogueDocumentId } from '../../utils/formatDialogueTitle'

type OpenDialogueState = Pick<
  GraphState,
  'documentId' | 'document' | 'dialogueMetadata' | 'activeLoadSeq'
>

export interface DialogueRef {
  documentId: string | null
  /** Nom à citer à l'auteur : titre du document, sinon son identifiant. */
  label: string
}

export interface DialogueOrigin extends DialogueRef {
  loadSeq: number
}

export function openDialogueId(
  state: Pick<GraphState, 'documentId' | 'dialogueMetadata'>,
): string | null {
  return state.documentId || state.dialogueMetadata.filename || null
}

export function openDialogueRef(state: OpenDialogueState): DialogueRef {
  const documentId = openDialogueId(state)
  const title = (state.document as { title?: unknown } | null | undefined)?.title
  const label =
    typeof title === 'string' && title.trim()
      ? title.trim()
      : documentId
        ? dialogueDocumentId(documentId)
        : 'dialogue sans nom'
  return { documentId, label }
}

export function captureDialogueOrigin(state: OpenDialogueState): DialogueOrigin {
  return { ...openDialogueRef(state), loadSeq: state.activeLoadSeq }
}

/** Ce dialogue est-il affiché, même après une réouverture ? */
export function isDialogueOpen(
  ref: DialogueRef,
  state: Pick<GraphState, 'documentId' | 'dialogueMetadata'>,
): boolean {
  return openDialogueId(state) === ref.documentId
}

/** Le graphe est-il celui de la demande, sans changement ni rechargement depuis ? */
export function isOriginStillOpen(origin: DialogueOrigin, state: OpenDialogueState): boolean {
  return state.activeLoadSeq === origin.loadSeq && isDialogueOpen(origin, state)
}
