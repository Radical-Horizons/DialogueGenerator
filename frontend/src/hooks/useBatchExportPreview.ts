/** Aperçu de l'export d'une sélection de dialogues, depuis l'Accueil (Story 5.5 / FR53). */
import { useCallback, useState } from 'react'
import { batchPreviewUnityDialogues } from '../api/dialogues'
import type { UseToastFn } from '../store/toastStore'
import type { BatchExportPreviewResponse } from '../types/api'
import { getErrorMessage } from '../types/errors'

export interface UseBatchExportPreviewResult {
  isOpen: boolean
  isLoading: boolean
  error: string | null
  preview: BatchExportPreviewResponse | null
  open: (documentIds: string[]) => Promise<void>
  close: () => void
}

const CLOSED = { isOpen: false, isLoading: false, error: null, preview: null }

export function useBatchExportPreview(toast: UseToastFn): UseBatchExportPreviewResult {
  const [state, setState] = useState<Omit<UseBatchExportPreviewResult, 'open' | 'close'>>(CLOSED)

  const close = useCallback(() => setState(CLOSED), [])

  const open = useCallback(
    async (documentIds: string[]) => {
      setState({ ...CLOSED, isOpen: true, isLoading: true })
      try {
        const preview = await batchPreviewUnityDialogues({ document_ids: documentIds })
        setState({ ...CLOSED, isOpen: true, preview })
      } catch (err) {
        const error = getErrorMessage(err)
        setState({ ...CLOSED, isOpen: true, error })
        toast(error, 'error')
      }
    },
    [toast],
  )

  return { ...state, open, close }
}
