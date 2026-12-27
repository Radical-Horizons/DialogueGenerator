/** Aperçu de l'export d'une sélection de dialogues, depuis l'Accueil (Story 5.5 / FR53). */
import { useCallback, useState } from 'react'
import { batchPreviewUnityDialogues } from '../api/dialogues'
import type { BatchExportPreviewResponse } from '../types/api'
import { exportFailureMessage } from '../utils/graphApiErrors'

export interface UseBatchExportPreviewResult {
  isOpen: boolean
  isLoading: boolean
  error: { message: string; retry: () => void } | null
  preview: BatchExportPreviewResponse | null
  open: (documentIds: string[]) => Promise<void>
  close: () => void
}

const CLOSED = { isOpen: false, isLoading: false, error: null, preview: null }

export function useBatchExportPreview(): UseBatchExportPreviewResult {
  const [state, setState] = useState<Omit<UseBatchExportPreviewResult, 'open' | 'close'>>(CLOSED)

  const close = useCallback(() => setState(CLOSED), [])

  const open = useCallback(
    async (documentIds: string[]) => {
      setState({ ...CLOSED, isOpen: true, isLoading: true })
      try {
        const preview = await batchPreviewUnityDialogues({ document_ids: documentIds })
        setState({ ...CLOSED, isOpen: true, preview })
      } catch (err) {
        const retry = () => void open(documentIds)
        setState({ ...CLOSED, isOpen: true, error: { message: exportFailureMessage('Aperçu impossible', err), retry } })
      }
    },
    [],
  )

  return { ...state, open, close }
}
