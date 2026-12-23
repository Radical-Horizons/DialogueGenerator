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

/** Graphe resté en mémoire après le démontage de son éditeur (Accueil, Réglages…). */
let left: { documentId: string | null; loadSeq: number } | null = null

/** L'éditeur se démonte : plus rien n'enregistre ce graphe. */
export function noteGraphEditorUnmounted(state: OpenDialogueState): void {
  left = { documentId: openDialogueId(state), loadSeq: state.activeLoadSeq }
}

export function noteGraphEditorMounted(): void {
  left = null
}

/**
 * Graphe encore en mémoire mais que rien n'enregistrera plus : éditeur démonté, ou autre scène en
 * chargement (le dernier enregistrement est parti). Un texte payé ne s'y pose pas, il attend.
 */
export function isGraphLeft(state: OpenDialogueState & Pick<GraphState, 'isLoading'>): boolean {
  if (state.isLoading) return true
  return left !== null && left.loadSeq === state.activeLoadSeq && left.documentId === openDialogueId(state)
}
