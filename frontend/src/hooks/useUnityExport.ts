/**
 * « Export Unity » et son aperçu depuis l'éditeur. Un seul rendu, celui du serveur sur le document
 * enregistré : le verdict porte sur le texte montré, et ce texte est celui qui part au jeu. Conforme,
 * le fichier se télécharge aussitôt ; le panneau ne s'ouvre que s'il y a quelque chose à y lire.
 */
import { useCallback, useState } from 'react'
import { useGraphStore } from '../store/graphStore'
import type { UseToastFn } from '../store/toastStore'
import { renderSavedDialogue } from '../store/utils/savedDialogueRender'
import type { ExportPreviewResponse } from '../types/graph'
import { EMPTY_SCENE_EXPORT_MESSAGE, exportFailureMessage, exportRefusedMessage } from '../utils/graphApiErrors'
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
 * @param schemaPanel - Panneau où l'auteur lit le verdict, ou la panne et « Réessayer ».
 * @param deliverExport - Téléchargement du fichier, gardé ensuite par le bandeau.
 */
export function useUnityExport(
  toast: UseToastFn,
  schemaPanel: Pick<SchemaValidationPanelControls, 'open' | 'close' | 'show' | 'showFailure'>,
  { deliverExport }: Pick<UseUnityExportDownloadResult, 'deliverExport'>,
): UseUnityExportResult {
  const [preview, setPreview] = useState<ExportPreviewResponse | null>(null)
  const { open, close, show, showFailure } = schemaPanel

  /** Rendu conforme, ou `null` : ce qui bloque est alors dit à l'auteur ; `retry` relance le geste entier. */
  const renderConforming = useCallback(async (retry: () => void) => {
    if (useGraphStore.getState().nodes.length === 0) {
      toast(EMPTY_SCENE_EXPORT_MESSAGE, 'warning')
      return null
    }
    const { documentId } = useGraphStore.getState()
    // Scène quittée pendant l'attente : son verdict ne s'affiche pas sur la suivante.
    const left = () => useGraphStore.getState().documentId !== documentId
    // `open` attache le verdict attendu à cette scène ; le panneau reste fermé, lui, jusqu'à un problème.
    open()
    close()
    try {
      const rendered = await renderSavedDialogue()
      if (left()) return null
      if (rendered.validation.warnings?.length) open()
      show(rendered.validation)
      if (rendered.validation.is_valid) return rendered
      toast(exportRefusedMessage(rendered.validation.error_count), 'error')
    } catch (err) {
      if (left()) return null
      showFailure({ message: exportFailureMessage('Export impossible', err), onRetry: retry })
    }
    return null
  }, [toast, open, close, show, showFailure])

  const deliver = useCallback(
    async (rendered: ExportPreviewResponse) => {
      try {
        const filename = await deliverExport(rendered.json_content, rendered.filename)
        toast(`Scène exportée : ${filename}`, 'success', 3000)
      } catch (err) {
        console.error('Téléchargement de l’export impossible :', err)
        toast('Téléchargement impossible. Réessayer.', 'error')
      }
    },
    [toast, deliverExport],
  )

  const handleExportUnity = useCallback(async () => {
    const attempt = async (): Promise<void> => {
      const rendered = await renderConforming(() => void attempt())
      if (rendered) await deliver(rendered)
    }
    await attempt()
  }, [renderConforming, deliver])

  const handlePreviewExport = useCallback(async () => {
    const attempt = async (): Promise<void> => setPreview(await renderConforming(() => void attempt()))
    await attempt()
  }, [renderConforming])

  const closePreview = useCallback(() => setPreview(null), [])

  const handleExportFromPreview = useCallback(() => {
    if (!preview) return
    void deliver(preview)
    setPreview(null)
  }, [preview, deliver])

  return { handleExportUnity, handlePreviewExport, preview, handleExportFromPreview, closePreview }
}
