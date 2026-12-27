/** Champs de réplique ouverts : le texte d'où l'auteur est parti, et celui que l'option affichée porte depuis. */
import { useGraphStore } from '../graphStore'
import { openDialogueId } from '../utils/dialogueOrigin'

interface LineEdit {
  dialogueId: string
  /** Texte à l'ouverture du champ. */
  text: string
  /** Texte rendu depuis à l'option affichée. */
  kept?: string
}

const lineEdits = new Map<string, LineEdit>()

/** Texte de la réplique dans le graphe ouvert, `null` si le nœud n'y est pas. */
export function currentLine(nodeId: string): string | null {
  const node = useGraphStore.getState().nodes.find((n) => n.id === nodeId)
  const line = (node?.data as { line?: unknown } | undefined)?.line
  return node ? (typeof line === 'string' ? line : '') : null
}

/**
 * Ouverture du champ de la réplique : son texte de départ fait foi pour la retouche consignée à la
 * sortie, et pour une réécriture CTRL+K acceptée pendant la saisie (jamais le texte à moitié tapé).
 */
export function beginLineEdit(nodeId: string): void {
  const dialogueId = openDialogueId(useGraphStore.getState())
  const text = currentLine(nodeId)
  if (dialogueId && text !== null) lineEdits.set(nodeId, { dialogueId, text })
}

/** Retire le champ qui se ferme et rend d'où il était parti. */
export function takeLineEdit(nodeId: string): LineEdit | undefined {
  const edit = lineEdits.get(nodeId)
  lineEdits.delete(nodeId)
  return edit
}

/** L'option affichée porte maintenant ce texte. */
export function keepLineEditText(nodeId: string, line: string): void {
  const edit = lineEdits.get(nodeId)
  if (edit) edit.kept = line
}

/** Texte de la réplique à l'ouverture de son champ, s'il est ouvert dans le dialogue affiché. */
export function lineEditStartText(nodeId: string): string | null {
  const start = lineEdits.get(nodeId)
  if (!start || start.dialogueId !== openDialogueId(useGraphStore.getState())) return null
  return start.text
}

/** Champ ouvert : le dernier texte de l'auteur que l'option affichée porte, `null` sinon. */
export function lineEditKeptText(nodeId: string): string | null {
  const start = lineEditStartText(nodeId)
  return start === null ? null : (lineEdits.get(nodeId)?.kept ?? start)
}
