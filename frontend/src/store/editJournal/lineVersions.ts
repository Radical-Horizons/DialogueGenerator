/** Versions qu'un geste de l'auteur sur le texte d'une réplique ajoute au journal d'édition. */
import { useEditJournalStore } from '../editJournalStore'
import { useGraphStore } from '../graphStore'
import { openDialogueId } from '../utils/dialogueOrigin'
import { commitNodeText } from '../utils/nodeTextField'
import { currentLine, takeLineEdit } from './lineFields'
import { retouchShownOption } from './replies'

/**
 * Retouche de la réplique (sortie du champ, réécriture acceptée) : une version « Retouchée » si le
 * texte n'est plus `before` ; rien sinon, ni si la dernière version a déjà ce texte.
 */
export function recordLineRetouche(
  nodeId: string,
  before: string,
  options: { rewrite?: boolean; dialogueId?: string } = {},
): void {
  const dialogueId = openDialogueId(useGraphStore.getState())
  if (options.dialogueId && options.dialogueId !== dialogueId) return
  const text = currentLine(nodeId)
  if (!dialogueId || text === null || text === before) return
  useEditJournalStore.getState().recordVersion(
    dialogueId,
    nodeId,
    { by: 'auteur', kind: 'retouchee', ...(options.rewrite ? { rewrite: true as const } : {}), text },
    { before },
  )
  retouchShownOption(dialogueId, nodeId, text)
}

/** Sortie du champ : une version « Retouchée » si le texte a changé, dans le dialogue d'ouverture. */
export function endLineEdit(nodeId: string): void {
  const start = takeLineEdit(nodeId)
  if (start) recordLineRetouche(nodeId, start.text, { dialogueId: start.dialogueId })
}

/**
 * Restaure une version : la réplique reprend son texte en une seule étape d'undo, et une version
 * « Restaurée » (depuis l'heure de la source) s'ajoute ; aucune version n'est retirée.
 */
export function restoreLineVersion(nodeId: string, source: { text: string; at: string }): boolean {
  const graph = useGraphStore.getState()
  const dialogueId = openDialogueId(graph)
  const before = currentLine(nodeId)
  if (!dialogueId || before === null || before === source.text) return false
  graph.endFieldEditBurst()
  graph.runAsSingleUndoStep(() => commitNodeText(nodeId, 'line', source.text))
  useGraphStore.getState().endFieldEditBurst()
  useEditJournalStore.getState().recordVersion(
    dialogueId,
    nodeId,
    { by: 'auteur', kind: 'restauree', ...(source.at ? { restoredFrom: source.at } : {}), text: source.text },
    { before, restore: true },
  )
  retouchShownOption(dialogueId, nodeId, source.text)
  return true
}
