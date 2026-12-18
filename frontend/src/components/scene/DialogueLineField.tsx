/**
 * Champ d'écriture d'une réplique (stories 18.5a, 18.5b) sur `InSituTextField`. Monté dans la
 * carte de la scène et le bloc de script : c'est le seul écrivain de la réplique,
 * `NodeEditorPanel` et `UnityDialogueEditor` la montrent en lecture (A14). La demande d'édition
 * (`nodeEditRequest`) d'un nœud ouvre ce champ.
 */
import { memo, useCallback, useRef } from 'react'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'
import { IN_SITU_FIELD_HINT, InSituTextField } from './InSituTextField'
import { commitNodeText, readNodeText } from './nodeTextField'
import { useRewriteAvailable } from './rewrite/useRewriteAvailable'
import { useReviewHighlights } from '../../store/sceneReviewStore'
import { recordLineRetouche } from '../../store/editJournalStore'

export const DIALOGUE_LINE_FIELD_HINT = IN_SITU_FIELD_HINT
export const DIALOGUE_LINE_FIELD_PLACEHOLDER =
  'Ce que dit le personnage. *Une didascalie entre astérisques.*'
export const DIALOGUE_LINE_READ_PLACEHOLDER = 'Écrire la réplique…'
export const DIALOGUE_LINE_EMPTY_READONLY = 'Réplique vide'

export interface DialogueLineFieldProps {
  nodeId: string
  /** Invité, playthrough, aperçu : la réplique se lit, rien ne s'y écrit. */
  readOnly: boolean
  /** Nom accessible du champ. */
  label?: string
  /** Hauteur au-delà de laquelle le champ défile au lieu de grandir. */
  maxHeight?: number
  onEditingChange?: (editing: boolean) => void
  /** `script` : typographie du bloc de script (serif 19 px, interligne 1,6) ; `cardTech` : lentille Technique. */
  variant?: DialogueLineFieldVariant
  /** Lu au clic : faux, le clic ne monte pas le champ (plusieurs cartes sélectionnées). */
  canStartEditing?: () => boolean
  /** Faux : la lecture ne défile pas et la molette reste à l'hôte (carte non sélectionnée). */
  readScrollable?: boolean
  /** L'hôte est affiché : une demande d'édition (`requestNodeEdit`) de ce nœud ouvre le champ. */
  acceptEditRequest?: boolean
}

export type DialogueLineFieldVariant = 'card' | 'script' | 'cardTech'

const serveEditRequest = () => useGraphViewStore.getState().clearNodeEditRequest()

export const DialogueLineField = memo(function DialogueLineField({
  nodeId,
  readOnly,
  label = 'Texte de la réplique',
  maxHeight,
  onEditingChange,
  variant = 'card',
  canStartEditing,
  readScrollable = true,
  acceptEditRequest = false,
}: DialogueLineFieldProps) {
  const line = useGraphStore(readNodeText(nodeId, 'line'))
  const editRequested = useGraphViewStore((state) => state.nodeEditRequest === nodeId)
  const rewritable = useRewriteAvailable(readOnly)
  const highlights = useReviewHighlights(nodeId, 'line', null)
  // Texte à l'ouverture du champ : à la sortie (démontage compris), une retouche devient une version (20.17).
  const editStart = useRef<{ nodeId: string; text: string } | null>(null)
  const handleEditingChange = useCallback(
    (editing: boolean) => {
      if (editing) {
        editStart.current = { nodeId, text: readNodeText(nodeId, 'line')(useGraphStore.getState()) }
      } else if (editStart.current) {
        const start = editStart.current
        editStart.current = null
        recordLineRetouche(start.nodeId, start.text)
      }
      onEditingChange?.(editing)
    },
    [nodeId, onEditingChange],
  )
  return (
    <InSituTextField
      value={line}
      onCommit={(text) => commitNodeText(nodeId, 'line', text)}
      targetKey={nodeId}
      readOnly={readOnly}
      label={label}
      variant={variant}
      testIdPrefix="dialogue-line"
      fieldPlaceholder={DIALOGUE_LINE_FIELD_PLACEHOLDER}
      readPlaceholder={DIALOGUE_LINE_READ_PLACEHOLDER}
      emptyReadOnly={DIALOGUE_LINE_EMPTY_READONLY}
      maxHeight={maxHeight}
      onEditingChange={handleEditingChange}
      canStartEditing={canStartEditing}
      readScrollable={readScrollable}
      editRequested={editRequested && acceptEditRequest}
      onEditRequestServed={serveEditRequest}
      rewriteTarget={rewritable ? { nodeId, field: 'line' } : undefined}
      highlights={highlights}
    />
  )
})
