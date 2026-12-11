/**
 * Champ d'écriture du texte d'une réponse (story 18.6) sur `InSituTextField`, mêmes règles que
 * la réplique. Chaque frappe passe par `updateChoiceText` : `choices` reconstruit depuis le store
 * courant avec un seul `text` changé (garde-fou 3). C'est l'écrivain de `choices[].text` dans la
 * scène, que `NodeEditorPanel` et `UnityDialogueEditor` montrent en lecture (A14). Une demande
 * d'édition de la réponse (`choiceEditRequest`, posée par « + Réponse ») ouvre ce champ.
 */
import { memo } from 'react'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'
import { choiceKeyOf } from '../../utils/stableChoiceId'
import { InSituTextField } from './InSituTextField'

export const DIALOGUE_CHOICE_FIELD_PLACEHOLDER = 'Ce que répond le joueur.'
export const DIALOGUE_CHOICE_EMPTY = 'Réponse vide'

export interface DialogueChoiceFieldProps {
  nodeId: string
  /** `choiceId`, sinon `__idx_<index>` : la clé du port de la réponse. */
  choiceKey: string
  readOnly: boolean
  label: string
  /** `card` : sans 13,5 px ; `script` : sans 15 px ; `cardTech` : lentille Technique, une ligne. */
  variant: 'card' | 'script' | 'cardTech'
  /** Id de « ▲ RÉPONSE VIDE », ajouté à la description du champ. */
  describedBy?: string
  onEditingChange?: (editing: boolean) => void
  canStartEditing?: () => boolean
  /** L'hôte est affiché : une demande d'édition (`requestChoiceEdit`) de cette réponse ouvre le champ. */
  acceptEditRequest?: boolean
}

type ChoiceLike = { choiceId?: unknown; text?: unknown }

const readChoiceText =
  (nodeId: string, choiceKey: string) => (state: ReturnType<typeof useGraphStore.getState>) => {
    const choices = state.nodes.find((n) => n.id === nodeId)?.data?.choices as ChoiceLike[] | undefined
    const choice = choices?.find((c, i) => choiceKeyOf(c, i) === choiceKey)
    return typeof choice?.text === 'string' ? choice.text : ''
  }

function commitChoiceText(nodeId: string, choiceKey: string, text: string): void {
  const { nodes, updateChoiceText, clearDocumentFieldError } = useGraphStore.getState()
  const choices = (nodes.find((n) => n.id === nodeId)?.data?.choices ?? []) as ChoiceLike[]
  const index = choices.findIndex((c, i) => choiceKeyOf(c, i) === choiceKey)
  if (index < 0) return
  updateChoiceText(nodeId, choiceKey, text)
  clearDocumentFieldError(nodeId, `choices.${index}.text`)
}

const serveEditRequest = () => useGraphViewStore.getState().clearChoiceEditRequest()

export const DialogueChoiceField = memo(function DialogueChoiceField({
  nodeId,
  choiceKey,
  readOnly,
  label,
  variant,
  describedBy,
  onEditingChange,
  canStartEditing,
  acceptEditRequest = false,
}: DialogueChoiceFieldProps) {
  const text = useGraphStore(readChoiceText(nodeId, choiceKey))
  const editRequested = useGraphViewStore(
    (state) => state.choiceEditRequest?.nodeId === nodeId && state.choiceEditRequest.choiceKey === choiceKey
  )
  return (
    <InSituTextField
      value={text}
      onCommit={(next) => commitChoiceText(nodeId, choiceKey, next)}
      targetKey={`${nodeId}\u0000${choiceKey}`}
      readOnly={readOnly}
      label={label}
      variant={variant === 'card' ? 'choiceCard' : variant === 'cardTech' ? 'choiceCardTech' : 'choiceScript'}
      testIdPrefix="dialogue-choice"
      fieldPlaceholder={DIALOGUE_CHOICE_FIELD_PLACEHOLDER}
      readPlaceholder={DIALOGUE_CHOICE_EMPTY}
      emptyReadOnly={DIALOGUE_CHOICE_EMPTY}
      describedBy={describedBy}
      onEditingChange={onEditingChange}
      canStartEditing={canStartEditing}
      // Une réponse n'est jamais bornée en hauteur : la molette doit rester au canvas.
      readScrollable={false}
      editRequested={editRequested && acceptEditRequest}
      onEditRequestServed={serveEditRequest}
    />
  )
})
