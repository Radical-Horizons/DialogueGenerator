/**
 * Opérations batch sur la sélection multiple de nœuds (Story 2.11 FR32).
 * Supprimer la sélection ne demande rien (story 20.18 lot C) : une étape d'undo, toast
 * « n répliques supprimées · Annuler » ; un échec partiel garde les nœuds restants sélectionnés.
 */
import { useState, useCallback } from 'react'
import { useGraphStore } from '../store/graphStore'
import { getErrorMessage } from '../types/errors'
import { removeNodesWithUndoToast } from './useNodeRemovalToast'
import type { UseToastFn } from '../store/toastStore'

interface BatchOperationOptions {
  variant?: 'success' | 'warning'
  detail?: string
}

export interface UseBatchOperationsReturn {
  handleBatchDeleteSelection: () => void
  handleBatchTagSelection: (tag: string) => void
  handleBatchValidateSelection: () => Promise<void>
  showValidationReportForSelection: boolean
  setShowValidationReportForSelection: (show: boolean) => void
}

export function useBatchOperations(toast: UseToastFn): UseBatchOperationsReturn {
  const [showValidationReportForSelection, setShowValidationReportForSelection] = useState(false)

  const notifyBatchOperationApplied = useCallback(
    (count: number, options?: BatchOperationOptions) => {
      const pluralSuffix = count > 1 ? 's' : ''
      const message = `Opération appliquée à ${count} nœud${pluralSuffix}`
      const detail = options?.detail ? ` ${options.detail}` : ''
      toast(`${message}${detail}`, options?.variant ?? 'success', 3000)
    },
    [toast]
  )

  const handleBatchDeleteSelection = useCallback(() => {
    const { selectedNodeIds, clearSelection, setSelectedNodes } = useGraphStore.getState()
    if (selectedNodeIds.length <= 1) return
    const { deleted, failed } = removeNodesWithUndoToast(selectedNodeIds)
    if (failed.length > 0) {
      const failureDetail = failed
        .map((f) => (f.reason ? `${f.id} (${f.reason})` : f.id))
        .join(', ')
      toast(
        `${deleted.length} nœud${deleted.length > 1 ? 's' : ''} supprimé(s), ${failed.length} échec(s): ${failureDetail}`,
        'warning',
        5000
      )
      setSelectedNodes(failed.map((f) => f.id))
    } else {
      clearSelection()
    }
  }, [toast])

  const handleBatchTagSelection = useCallback(
    (tag: string) => {
      const { selectedNodeIds, batchTagNodes } = useGraphStore.getState()
      const ids = [...selectedNodeIds]
      if (ids.length <= 1) return
      const taggedCount = batchTagNodes(ids, tag)
      if (taggedCount === 0) {
        toast(`Tag « ${tag} » déjà posé sur la sélection`, 'info', 3000)
        return
      }
      notifyBatchOperationApplied(taggedCount)
    },
    [notifyBatchOperationApplied, toast]
  )

  const handleBatchValidateSelection = useCallback(async () => {
    const { selectedNodeIds, validateGraph } = useGraphStore.getState()
    const ids = [...selectedNodeIds]
    if (ids.length <= 1) return
    try {
      await validateGraph()
      setShowValidationReportForSelection(true)
      const selectedIssues = useGraphStore.getState().validationErrors.filter(
        (issue) => issue.node_id != null && ids.includes(issue.node_id)
      )
      if (selectedIssues.length > 0) {
        notifyBatchOperationApplied(ids.length, {
          variant: 'warning',
          detail: `(${selectedIssues.length} signalement${selectedIssues.length > 1 ? 's' : ''})`,
        })
      } else {
        notifyBatchOperationApplied(ids.length)
      }
    } catch (err) {
      toast(`Erreur lors de la validation: ${getErrorMessage(err)}`, 'error')
    }
  }, [notifyBatchOperationApplied, toast])

  return {
    handleBatchDeleteSelection,
    handleBatchTagSelection,
    handleBatchValidateSelection,
    showValidationReportForSelection,
    setShowValidationReportForSelection,
  }
}
