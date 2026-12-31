/**
 * Opérations batch sur la sélection multiple de nœuds (Story 2.11 FR32).
 * Supprimer la sélection ne demande rien (story 20.18 lot C) : une étape d'undo, toast
 * « n répliques supprimées · Annuler » ; un échec partiel garde les nœuds restants sélectionnés.
 */
import { useState, useCallback } from 'react'
import { useGraphStore } from '../store/graphStore'
import { failureMessage } from '../types/errors'
import { removeNodesWithUndoToast } from './useNodeRemovalToast'
import type { UseToastFn } from '../store/toastStore'
import { countLabel } from '../utils/countLabel'

export interface UseBatchOperationsReturn {
  handleBatchDeleteSelection: () => void
  handleBatchTagSelection: (tag: string) => void
  handleBatchValidateSelection: () => Promise<void>
  showValidationReportForSelection: boolean
  setShowValidationReportForSelection: (show: boolean) => void
}

export function useBatchOperations(toast: UseToastFn): UseBatchOperationsReturn {
  const [showValidationReportForSelection, setShowValidationReportForSelection] = useState(false)

  const notifyValidated = useCallback(
    (count: number, issueCount: number) =>
      toast(
        `Validation de ${countLabel(count, 'réplique')} : ${issueCount > 0 ? countLabel(issueCount, 'signalement') : 'aucun problème'}`,
        issueCount > 0 ? 'warning' : 'success',
        3000
      ),
    [toast]
  )

  const handleBatchDeleteSelection = useCallback(() => {
    const { selectedNodeIds, clearSelection, setSelectedNodes } = useGraphStore.getState()
    if (selectedNodeIds.length <= 1) return
    const { deleted, failed } = removeNodesWithUndoToast(selectedNodeIds)
    if (failed.length > 0) {
      toast(
        `${deleted.length} ${deleted.length > 1 ? 'répliques supprimées' : 'réplique supprimée'} ; ${
          failed.length > 1 ? `${failed.length} n'étaient plus` : "1 n'était plus"
        } dans la scène.`,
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
        toast(`Étiquette « ${tag} » déjà posée sur la sélection`, 'info', 3000)
        return
      }
      toast(`Étiquette « ${tag} » ajoutée à ${countLabel(taggedCount, 'réplique')}`, 'success', 3000)
    },
    [toast]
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
      notifyValidated(ids.length, selectedIssues.length)
    } catch (err) {
      toast(failureMessage('Validation impossible', err), 'error')
    }
  }, [notifyValidated, toast])

  return {
    handleBatchDeleteSelection,
    handleBatchTagSelection,
    handleBatchValidateSelection,
    showValidationReportForSelection,
    setShowValidationReportForSelection,
  }
}
