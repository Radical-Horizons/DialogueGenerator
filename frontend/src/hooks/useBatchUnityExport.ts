/**
 * Hook export batch Unity depuis la bibliothèque de dialogues (Story 5.2 / FR50).
 *
 * Orchestration séquentielle côté client pour progression et annulation (AbortController).
 */
import { useCallback, useRef, useState } from 'react'
import { batchExportUnityDialogues } from '../api/dialogues'
import type { BatchExportFailedItem } from '../types/api'
import type { UseToastFn } from '../store/toastStore'
import { getErrorMessage } from '../types/errors'
import { exportFailureMessage, stopsExportBatch } from '../utils/graphApiErrors'
import { formatBatchExportSummary } from '../utils/batchExportLabels'

export interface BatchExportProgress {
  current: number
  total: number
}

export interface BatchExportSummaryState {
  exportedCount: number
  failedCount: number
  cancelled: boolean
  /** Lot arrêté par une panne : phrase à montrer avec « Réessayer », qui reprend les scènes restantes. */
  failure: string | null
  failed: BatchExportFailedItem[]
  exportedFilenames: string[]
}

export interface UseBatchUnityExportResult {
  checkedDocumentIds: Set<string>
  toggleDocumentCheck: (documentId: string) => void
  selectAllFiltered: (documentIds: string[]) => void
  clearChecks: () => void
  setCheckedDocumentIds: (ids: Set<string>) => void
  isBatchExporting: boolean
  batchProgress: BatchExportProgress | null
  batchSummary: BatchExportSummaryState | null
  dismissSummary: () => void
  startBatchExport: (documentIds: string[]) => Promise<void>
  cancelBatchExport: () => void
  retryFailedExports: () => Promise<void>
}

/**
 * Hook batch export Unity — sélection, progression, annulation.
 */
export function useBatchUnityExport(toast: UseToastFn): UseBatchUnityExportResult {
  const [checkedDocumentIds, setCheckedDocumentIdsState] = useState<Set<string>>(new Set())
  const [isBatchExporting, setIsBatchExporting] = useState(false)
  const [batchProgress, setBatchProgress] = useState<BatchExportProgress | null>(null)
  const [batchSummary, setBatchSummary] = useState<BatchExportSummaryState | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const retryRef = useRef<{ ids: string[]; ready: string[] }>({ ids: [], ready: [] })

  const toggleDocumentCheck = useCallback((documentId: string) => {
    setCheckedDocumentIdsState((prev) => {
      const next = new Set(prev)
      if (next.has(documentId)) {
        next.delete(documentId)
      } else {
        next.add(documentId)
      }
      return next
    })
  }, [])

  const selectAllFiltered = useCallback((documentIds: string[]) => {
    setCheckedDocumentIdsState(new Set(documentIds))
  }, [])

  const clearChecks = useCallback(() => {
    setCheckedDocumentIdsState(new Set())
  }, [])

  const setCheckedDocumentIds = useCallback((ids: Set<string>) => {
    setCheckedDocumentIdsState(new Set(ids))
  }, [])

  const dismissSummary = useCallback(() => {
    setBatchSummary(null)
  }, [])

  const runBatchLoop = useCallback(
    /** `ready` : scènes déjà exportées par l'essai précédent, gardées au bilan et au téléchargement. */
    async (documentIds: string[], ready: string[] = []) => {
      if (documentIds.length === 0) {
        toast('Sélectionnez au moins un dialogue à exporter', 'warning')
        return
      }

      abortRef.current = new AbortController()
      setIsBatchExporting(true)
      setBatchSummary(null)
      setBatchProgress({ current: 0, total: documentIds.length })

      const exported: string[] = [...ready]
      const failed: BatchExportFailedItem[] = []
      let cancelled = false
      let failure: string | null = null
      let notExported: string[] = []

      try {
        for (let index = 0; index < documentIds.length; index += 1) {
          if (abortRef.current.signal.aborted) {
            cancelled = true
            break
          }

          const docId = documentIds[index]
          setBatchProgress({ current: index + 1, total: documentIds.length })

          try {
            const response = await batchExportUnityDialogues(
              { document_ids: [docId] },
              abortRef.current.signal,
            )
            exported.push(...response.exported)
            failed.push(...response.failed)
            if (abortRef.current?.signal.aborted) {
              cancelled = true
              break
            }
          } catch (err) {
            if (abortRef.current?.signal.aborted) {
              cancelled = true
              break
            }
            if (stopsExportBatch(err)) {
              failure = exportFailureMessage('Export impossible', err)
              notExported = documentIds.slice(index)
              break
            }
            failed.push({ id: docId, errors: [getErrorMessage(err)] })
          }
        }
      } finally {
        setIsBatchExporting(false)
        setBatchProgress(null)
        abortRef.current = null
      }

      retryRef.current = { ids: [...failed.map((item) => item.id), ...notExported], ready: exported }
      const summary: BatchExportSummaryState = {
        exportedCount: exported.length,
        failedCount: failed.length,
        cancelled,
        failure,
        failed,
        exportedFilenames: [...exported],
      }
      setBatchSummary(summary)
      if (failure) return
      toast(
        formatBatchExportSummary(summary.exportedCount, summary.failedCount, cancelled),
        cancelled || failed.length > 0 ? 'warning' : 'success',
        5000,
      )
    },
    [toast],
  )

  const startBatchExport = useCallback(
    async (documentIds: string[]) => {
      await runBatchLoop(documentIds)
    },
    [runBatchLoop],
  )

  const cancelBatchExport = useCallback(() => {
    abortRef.current?.abort()
  }, [])

  const retryFailedExports = useCallback(async () => {
    const { ids, ready } = retryRef.current
    if (ids.length === 0) {
      return
    }
    setCheckedDocumentIdsState(new Set(ids))
    await runBatchLoop(ids, ready)
  }, [runBatchLoop])

  return {
    checkedDocumentIds,
    toggleDocumentCheck,
    selectAllFiltered,
    clearChecks,
    setCheckedDocumentIds,
    isBatchExporting,
    batchProgress,
    batchSummary,
    dismissSummary,
    startBatchExport,
    cancelBatchExport,
    retryFailedExports,
  }
}
