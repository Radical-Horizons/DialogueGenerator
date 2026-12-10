/**
 * Champ d'écriture du titre d'une réplique (story 18.7), dans l'en-tête de la carte et du bloc de
 * script : seul écrivain de `title` dans la scène, que `NodeEditorPanel` montre en lecture (A14).
 * Un titre généré s'y corrige comme un titre écrit à la main.
 */
import { memo, type CSSProperties } from 'react'
import { useGraphStore } from '../../store/graphStore'
import { InSituLineField } from './InSituLineField'
import { commitNodeText, readNodeText } from './nodeTextField'

export const DialogueTitleField = memo(function DialogueTitleField({
  nodeId,
  readOnly,
  fallbackText,
  placeholder = 'Sans titre',
  emptyReadOnly,
  uppercase,
  style,
  onEditingChange,
  canStartEditing,
}: {
  nodeId: string
  /** Invité ou sans droit : le titre se lit, rien ne s'y écrit. */
  readOnly: boolean
  /** Repli que l'hôte affiche (`displayName` dans le Script) : le champ s'ouvre dessus. */
  fallbackText?: string
  placeholder?: string
  /** Sans titre, en lecture seule ; absent, rien ne s'affiche. */
  emptyReadOnly?: string
  uppercase?: boolean
  style?: CSSProperties
  onEditingChange?: (editing: boolean) => void
  canStartEditing?: () => boolean
}) {
  const title = useGraphStore(readNodeText(nodeId, 'title'))
  return (
    <InSituLineField
      value={title}
      fallbackText={fallbackText}
      onCommit={(text) => commitNodeText(nodeId, 'title', text)}
      targetKey={nodeId}
      readOnly={readOnly}
      label="Titre"
      testIdPrefix="dialogue-title"
      placeholder={placeholder}
      emptyReadOnly={emptyReadOnly}
      uppercase={uppercase}
      style={style}
      onEditingChange={onEditingChange}
      canStartEditing={canStartEditing}
    />
  )
})
