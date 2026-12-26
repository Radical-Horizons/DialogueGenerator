/**
 * « Export Unity » et son aperçu depuis l'éditeur. Un seul rendu, celui du serveur sur le document
 * enregistré : le verdict porte sur le texte montré, et ce texte est celui qui part au jeu.
 */
import { useCallback, useState } from 'react'
import { useAuthStore } from '../store/authStore'
import { useGraphStore } from '../store/graphStore'
import type { UseToastFn } from '../store/toastStore'
import { renderSavedDialogue } from '../store/utils/savedDialogueRender'
import { getErrorMessage } from '../types/errors'
import type { ExportPreviewResponse } from '../types/graph'
import { EXPORT_VALIDATION_BLOCKED_MESSAGE } from '../utils/graphApiErrors'
import { downloadUnityExport } from '../utils/unityExportFile'
import type { SchemaValidationPanelControls } from './useSchemaValidationPanel'
import type { UseUnityExportDownloadResult } from './useUnityExportDownload'

export interface UseUnityExportResult {
  handleExportUnity: () => Promise<void>
  handlePreviewExport: () => Promise<void>
  /** Rendu montré dans l'aperçu ; `null` : aperçu fermé. */
  preview: ExportPreviewResponse | null
  handleExportFromPreview: () => void
  closePreview: () => void
}

/**
 * @param toast - Notifications utilisateur.
 * @param schemaPanel - Panneau où l'auteur lit le verdict.
 * @param registerSuccessfulExport - Bandeau « Télécharger ».
 */
export function useUnityExport(
  toast: UseToastFn,
  schemaPanel: Pick<SchemaValidationPanelControls, 'open' | 'show' | 'close'>,
  { registerSuccessfulExport }: Pick<UseUnityExportDownloadResult, 'registerSuccessfulExport'>,
): UseUnityExportResult {
  const [preview, setPreview] = useState<ExportPreviewResponse | null>(null)
  const { open, show, close } = schemaPanel

  /** Rendu conforme, ou `null` : ce qui bloque est alors dit à l'auteur. */
  const renderConforming = useCallback(async () => {
    if (useGraphStore.getState().nodes.length === 0) {
      toast('Aucun nœud à exporter', 'warning')
      return null
    }
    open()
    try {
      const rendered = await renderSavedDialogue()
      show(rendered.validation)
      if (rendered.validation.is_valid) return rendered
      toast(EXPORT_VALIDATION_BLOCKED_MESSAGE, 'error')
    } catch (err) {
      close()
      toast(getErrorMessage(err), 'error')
    }
    return null
  }, [toast, open, show, close])

  const deliver = useCallback(
    (rendered: ExportPreviewResponse) => {
      registerSuccessfulExport(rendered.json_content, rendered.filename)
      if (useAuthStore.getState().user?.role === 'guest') {
        void downloadUnityExport(rendered.json_content, rendered.filename)
      }
      toast(`Dialogue exporté : ${rendered.filename}`, 'success', 3000)
    },
    [toast, registerSuccessfulExport],
  )

  const handleExportUnity = useCallback(async () => {
    const rendered = await renderConforming()
    if (rendered) deliver(rendered)
  }, [renderConforming, deliver])

  const handlePreviewExport = useCallback(async () => {
    setPreview(await renderConforming())
  }, [renderConforming])

  const closePreview = useCallback(() => setPreview(null), [])

  const handleExportFromPreview = useCallback(() => {
    if (!preview) return
    deliver(preview)
    setPreview(null)
  }, [preview, deliver])

  return { handleExportUnity, handlePreviewExport, preview, handleExportFromPreview, closePreview }
}
