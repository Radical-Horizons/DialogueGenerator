/**
 * Flags de la scène ouverte, en fenêtre : le panneau existant, enregistré au fil du geste.
 */
import type { RefObject } from 'react'
import { useGraphStore } from '../../store/graphStore'
import { redesignSpacing } from '../../theme/redesignTokens'
import { DialogueFlagsPanel } from '../generation/DialogueFlagsPanel'
import { GraphSaveStatusIndicator } from '../graph/GraphSaveStatusIndicator'
import { SceneDialog } from './SceneWindow'
import { monoLabel } from './sceneStyles'

export function SceneFlagsWindow({
  readOnly,
  trigger,
  onClose,
}: {
  readOnly: boolean
  trigger: RefObject<HTMLElement>
  onClose: () => void
}) {
  const filename = useGraphStore((state) => state.dialogueMetadata?.filename || state.documentId || null)
  return (
    <SceneDialog title="Flags de la scène" trigger={trigger} onClose={onClose}>
      <DialogueFlagsPanel readOnly={readOnly} />
      {/* La fenêtre couvre la barre d'état : son état d'enregistrement se lit ici aussi. */}
      <div style={{ marginTop: redesignSpacing.md, minHeight: 14 }}>
        {readOnly ? (
          <span style={monoLabel}>Lecture seule</span>
        ) : (
          <GraphSaveStatusIndicator activeDialogueFilename={filename} />
        )}
      </div>
    </SceneDialog>
  )
}
