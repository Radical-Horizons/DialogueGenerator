import { useGraphStore } from '../../store/graphStore'
import { choiceKeyOf } from '../../utils/stableChoiceId'

/** Textes d'une réplique qui s'écrivent sur place dans la scène (stories 18.5b, 18.7). */
export type NodeTextField = 'line' | 'speaker' | 'title'

export const readNodeText =
  (nodeId: string, field: NodeTextField) =>
  (state: ReturnType<typeof useGraphStore.getState>): string => {
    const value = state.nodes.find((n) => n.id === nodeId)?.data?.[field]
    return typeof value === 'string' ? value : ''
  }

/** Écrit un texte sur les données courantes du nœud : jamais une copie périmée (garde-fou 3). */
export function commitNodeText(nodeId: string, field: NodeTextField, text: string): void {
  const { nodes, updateNode, clearDocumentFieldError } = useGraphStore.getState()
  const node = nodes.find((n) => n.id === nodeId)
  if (!node || node.data?.[field] === text) return
  updateNode(nodeId, { data: { ...node.data, [field]: text } })
  clearDocumentFieldError(nodeId, field)
}

type ChoiceLike = { choiceId?: unknown; text?: unknown }

/** Texte d'une réponse, `choiceKey` = `choiceKeyOf` ; vide si la réponse n'existe pas. */
export const readChoiceText =
  (nodeId: string, choiceKey: string) => (state: ReturnType<typeof useGraphStore.getState>): string => {
    const choices = state.nodes.find((n) => n.id === nodeId)?.data?.choices as ChoiceLike[] | undefined
    const choice = choices?.find((c, i) => choiceKeyOf(c, i) === choiceKey)
    return typeof choice?.text === 'string' ? choice.text : ''
  }

/** La réponse existe-t-elle encore ? */
export function hasChoice(state: ReturnType<typeof useGraphStore.getState>, nodeId: string, choiceKey: string): boolean {
  const choices = state.nodes.find((n) => n.id === nodeId)?.data?.choices as ChoiceLike[] | undefined
  return Array.isArray(choices) && choices.some((c, i) => choiceKeyOf(c, i) === choiceKey)
}

/** Écrit le texte d'une réponse par `updateChoiceText` (story 18.6) et efface son erreur. */
export function commitChoiceText(nodeId: string, choiceKey: string, text: string): void {
  const { nodes, updateChoiceText, clearDocumentFieldError } = useGraphStore.getState()
  const choices = (nodes.find((n) => n.id === nodeId)?.data?.choices ?? []) as ChoiceLike[]
  const index = choices.findIndex((c, i) => choiceKeyOf(c, i) === choiceKey)
  if (index < 0) return
  updateChoiceText(nodeId, choiceKey, text)
  clearDocumentFieldError(nodeId, `choices.${index}.text`)
}
