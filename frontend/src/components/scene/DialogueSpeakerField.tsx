/**
 * Champ d'écriture du locuteur d'une réplique (story 18.7), dans l'en-tête de la carte et du bloc
 * de script : seul écrivain de `speaker` dans la scène, que `NodeEditorPanel` et
 * `UnityDialogueEditor` montrent en lecture (A14). Suggestions depuis la distribution de la fiche,
 * figées à l'ouverture : une fiche déduite suit les locuteurs du graphe, donc la frappe elle-même.
 */
import { memo, type CSSProperties } from 'react'
import { useGraphStore } from '../../store/graphStore'
import { effectiveSceneSheet } from '../../store/slices/sceneSlice'
import { matchingSpeakers, sceneCastNames } from '../../utils/speakerSuggestions'
import { InSituLineField } from './InSituLineField'
import { commitNodeText, readNodeText } from './nodeTextField'

const openSceneCast = () => {
  const cast = sceneCastNames(effectiveSceneSheet(useGraphStore.getState()))
  return (typed: string) => matchingSpeakers(cast, typed)
}

export const DialogueSpeakerField = memo(function DialogueSpeakerField({
  nodeId,
  readOnly,
  placeholder,
  style,
  onEditingChange,
  canStartEditing,
}: {
  nodeId: string
  /** Invité ou sans droit : le nom se lit, rien ne s'y écrit. */
  readOnly: boolean
  /** Montré quand la réplique n'a pas de locuteur. */
  placeholder: string
  style?: CSSProperties
  onEditingChange?: (editing: boolean) => void
  canStartEditing?: () => boolean
}) {
  const speaker = useGraphStore(readNodeText(nodeId, 'speaker'))
  return (
    <InSituLineField
      value={speaker}
      onCommit={(text) => commitNodeText(nodeId, 'speaker', text)}
      targetKey={nodeId}
      readOnly={readOnly}
      label="Locuteur"
      testIdPrefix="dialogue-speaker"
      placeholder={placeholder}
      emptyReadOnly={placeholder}
      uppercase
      style={style}
      onEditingChange={onEditingChange}
      canStartEditing={canStartEditing}
      openSuggestions={openSceneCast}
    />
  )
})
