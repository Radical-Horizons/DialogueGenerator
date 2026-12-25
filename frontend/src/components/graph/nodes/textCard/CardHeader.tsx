import { redesignAccent } from '../../../../theme/redesignTokens'
import { DialogueSpeakerField } from '../../../scene/DialogueSpeakerField'
import { DialogueTitleField } from '../../../scene/DialogueTitleField'
import { useEditingFields } from '../../../scene/useEditingFields'
import { atMostOneCardSelected } from './cardGestures'

/**
 * Locuteur et titre du palier « écrire », écrits sur place (story 18.7). Trop longs, le titre cède
 * la place avant le nom ; en écriture, un champ qui n'a plus la place passe à la ligne au lieu
 * d'être coupé.
 */
export function WriteHeaderText({
  nodeId,
  hasTitle,
  selected,
  readOnly,
  onEditingChange,
}: {
  nodeId: string
  hasTitle: boolean
  selected: boolean
  readOnly: boolean
  onEditingChange: (field: string, editing: boolean) => void
}) {
  const { editing, onFieldEditingChange } = useEditingFields()
  const report = (field: string) => (next: boolean) => {
    onFieldEditingChange(field, next)
    onEditingChange(field, next)
  }
  return (
    <div
      data-testid="text-card-header-text"
      style={{
        flex: 1,
        minWidth: 0,
        display: 'flex',
        flexWrap: editing ? 'wrap' : 'nowrap',
        whiteSpace: 'nowrap',
        color: selected ? redesignAccent.light : undefined,
      }}
    >
      <DialogueSpeakerField
        nodeId={nodeId}
        readOnly={readOnly}
        placeholder="PNJ"
        style={{ flex: '0 1 auto', minWidth: 0 }}
        canStartEditing={atMostOneCardSelected}
        onEditingChange={report('speaker')}
      />
      {(hasTitle || !readOnly) && (
        <span aria-hidden style={{ flex: 'none', whiteSpace: 'pre' }}>
          {' · '}
        </span>
      )}
      <DialogueTitleField
        nodeId={nodeId}
        readOnly={readOnly}
        uppercase
        style={{ flex: '0 1000 auto', minWidth: 48 }}
        canStartEditing={atMostOneCardSelected}
        onEditingChange={report('title')}
      />
    </div>
  )
}
