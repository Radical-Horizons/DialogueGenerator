import { useGraphStore } from '../../../../store/graphStore'
import { useSceneDiagnosticsStore } from '../../../../store/sceneDiagnosticsStore'
import { validateSavedDialogue } from '../../../../store/utils/savedDialogueRender'
import { exportFailureMessage, schemaIssues } from '../../../../utils/graphApiErrors'

/** « Vérifier l'export Unity » : verdict du schéma sur le fichier livré, perdu si la scène a changé entre-temps. */
export async function checkUnityExport(): Promise<void> {
  const { setExportCheck } = useSceneDiagnosticsStore.getState()
  const { documentId } = useGraphStore.getState()
  const stillOpen = () => useGraphStore.getState().documentId === documentId
  setExportCheck({ status: 'running' })
  try {
    const result = await validateSavedDialogue()
    if (!stillOpen()) return
    const at = new Date().toISOString()
    setExportCheck(result.is_valid ? { status: 'valid', at } : { status: 'invalid', at, issues: schemaIssues(result) })
  } catch (error) {
    if (stillOpen()) setExportCheck({ status: 'failed', message: exportFailureMessage('Vérification impossible', error) })
  }
}
