/**
 * Gestes de lot de l'Accueil des scènes (`SceneHome`, story 20.26 lot C) : sélection, validation, aperçu,
 * export, téléchargement et ses options, journal, collections (créer avec la sélection,
 * modifier, supprimer, ajouter la sélection), ouverture depuis le rapport de validation.
 * Fenêtres qui vont avec : `DialogueBatchDialogs`.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import * as collectionsAPI from '../api/collections'
import type { CollectionWritePayload, DialogueCollection } from '../api/collections'
import { validateDocumentSchema as fetchDocumentVerdict } from '../api/dialogues'
import type { UseToastFn } from '../store/toastStore'
import { useGraphStore } from '../store/graphStore'
import { savePendingText } from '../store/utils/savedDialogueRender'
import type { UnityDialogueMetadata } from '../types/api'
import { getErrorMessage } from '../types/errors'
import {
  loadDownloadExportOptions,
  saveDownloadExportOptions,
  type DownloadExportOptions,
} from '../utils/downloadExportOptions'
import { dialogueDocumentId, normalizeDialogueFilenameKey } from '../utils/formatDialogueTitle'
import { exportFailureMessage, exportRefusedMessage, refusedExportIssues } from '../utils/graphApiErrors'
import { downloadAllExportedFiles, downloadPersistedUnityDialogue } from '../utils/unityExportDownload'
import { useBatchUnityExport, type UseBatchUnityExportResult } from './useBatchUnityExport'
import { useBatchDialogueValidation, type UseBatchDialogueValidationResult } from './useBatchDialogueValidation'
import { useBatchExportPreview, type UseBatchExportPreviewResult } from './useBatchExportPreview'
import { useSchemaValidationPanel, type SchemaValidationPanelControls } from './useSchemaValidationPanel'

function plural(count: number, word: string): string {
  return `${count} ${word}${count > 1 ? 's' : ''}`
}

export interface UseDialogueBatchActionsOptions {
  toast: UseToastFn
  /** Ids des dialogues affichés (filtres compris) : ce que prend « Tout sélectionner ». */
  visibleDocumentIds: string[]
  /** Ids de tout le listing : un dialogue qui en disparaît quitte la sélection. */
  listedDocumentIds: string[]
  /** « Ouvrir » d'une ligne du rapport de validation (nœud fautif optionnel). */
  onOpenFromReport: (documentId: string, focusNodeId?: string) => void
  /** Relit les collections après chaque écriture. */
  refreshCollections: () => Promise<void> | void
  /** Une collection vient d'être supprimée : la liste lève son filtre si c'était le sien. */
  onCollectionDeleted?: (collectionId: string) => void
}

export interface DialogueBatchActions {
  batch: UseBatchUnityExportResult
  batchValidation: UseBatchDialogueValidationResult
  batchPreview: UseBatchExportPreviewResult
  schemaPanel: SchemaValidationPanelControls
  checkedCount: number
  isChecked: (documentId: string) => boolean
  setChecked: (documentId: string, checked: boolean) => void
  /** Tout ce qui est affiché ; tout est déjà coché : plus rien. */
  toggleSelectAll: () => void
  allVisibleChecked: boolean
  clearSelection: () => void
  startValidate: () => Promise<void>
  startPreview: () => Promise<void>
  startExport: () => Promise<void>
  showValidationReport: boolean
  closeValidationReport: () => void
  openFromValidationReport: (documentId: string, focusNodeId?: string) => void
  downloadOptions: DownloadExportOptions
  setDownloadOptions: (options: DownloadExportOptions) => void
  showDownloadOptionsPanel: boolean
  setShowDownloadOptionsPanel: (open: boolean | ((open: boolean) => boolean)) => void
  showExportLogsPanel: boolean
  setShowExportLogsPanel: (open: boolean) => void
  isBatchDownloading: boolean
  downloadAllExported: () => Promise<void>
  downloadDialogue: (dialogue: UnityDialogueMetadata) => Promise<void>
  validateDocumentSchema: (dialogue: UnityDialogueMetadata) => Promise<void>
  isAddingToCollection: boolean
  /** Vrai si la sélection a été ajoutée. */
  addCheckedToCollection: (collectionId: string) => Promise<boolean>
  /** Crée la collection et y range la sélection courante, s'il y en a une. Lève en cas d'échec. */
  createCollection: (payload: CollectionWritePayload) => Promise<void>
  updateCollection: (collectionId: string, payload: CollectionWritePayload) => Promise<void>
  deleteCollection: (collection: DialogueCollection) => Promise<void>
}

export function useDialogueBatchActions({
  toast,
  visibleDocumentIds,
  listedDocumentIds,
  onOpenFromReport,
  refreshCollections,
  onCollectionDeleted,
}: UseDialogueBatchActionsOptions): DialogueBatchActions {
  const batch = useBatchUnityExport(toast)
  const batchValidation = useBatchDialogueValidation(toast)
  const schemaPanel = useSchemaValidationPanel()
  const batchPreview = useBatchExportPreview()
  const [showValidationReport, setShowValidationReport] = useState(false)
  const [downloadOptions, setDownloadOptionsState] = useState<DownloadExportOptions>(() =>
    loadDownloadExportOptions(),
  )
  const [showDownloadOptionsPanel, setShowDownloadOptionsPanel] = useState(false)
  const [showExportLogsPanel, setShowExportLogsPanel] = useState(false)
  const [isBatchDownloading, setIsBatchDownloading] = useState(false)
  const [isAddingToCollection, setIsAddingToCollection] = useState(false)

  const { checkedDocumentIds, setCheckedDocumentIds } = batch

  const listedKey = listedDocumentIds.join('\u0000')
  useEffect(() => {
    if (checkedDocumentIds.size === 0) return
    const listed = new Set(listedKey === '' ? [] : listedKey.split('\u0000'))
    const kept = Array.from(checkedDocumentIds).filter((id) => listed.has(id))
    if (kept.length !== checkedDocumentIds.size) setCheckedDocumentIds(new Set(kept))
  }, [listedKey, checkedDocumentIds, setCheckedDocumentIds])

  const isChecked = useCallback((documentId: string) => checkedDocumentIds.has(documentId), [checkedDocumentIds])

  const { toggleDocumentCheck, selectAllFiltered, clearChecks } = batch
  const setChecked = useCallback(
    (documentId: string, checked: boolean) => {
      if (checked !== checkedDocumentIds.has(documentId)) toggleDocumentCheck(documentId)
    },
    [checkedDocumentIds, toggleDocumentCheck],
  )

  // Exactement les dialogues affichés : deux cochés hors filtre ne valent pas deux affichés.
  const allVisibleChecked =
    visibleDocumentIds.length > 0 &&
    checkedDocumentIds.size === visibleDocumentIds.length &&
    visibleDocumentIds.every((id) => checkedDocumentIds.has(id))
  const toggleSelectAll = useCallback(() => {
    if (visibleDocumentIds.length === 0) return
    if (allVisibleChecked) clearChecks()
    else selectAllFiltered(visibleDocumentIds)
  }, [allVisibleChecked, visibleDocumentIds, clearChecks, selectAllFiltered])

  /**
   * Validation, aperçu et export lisent les fichiers. Le dialogue quitté à l'instant finit peut-être de s'enregistrer :
   * s'il est du lot, son dernier texte y passe d'abord. Faux : il n'a pas pu l'être.
   */
  const savePendingAmong = useCallback(
    async (ids: string[]) => {
      const openKey = normalizeDialogueFilenameKey(useGraphStore.getState().documentId ?? '')
      if (!ids.some((id) => normalizeDialogueFilenameKey(id) === openKey)) return true
      try {
        await savePendingText()
        return true
      } catch (err) {
        toast(getErrorMessage(err), 'error')
        return false
      }
    },
    [toast],
  )

  const { startBatchValidation } = batchValidation
  const startValidate = useCallback(async () => {
    const ids = Array.from(checkedDocumentIds)
    if (ids.length === 0 || !(await savePendingAmong(ids))) return
    setShowValidationReport(true)
    await startBatchValidation(ids)
  }, [checkedDocumentIds, savePendingAmong, startBatchValidation])

  const { open: openBatchPreview } = batchPreview
  const startPreview = useCallback(async () => {
    const ids = Array.from(checkedDocumentIds)
    if (ids.length === 0 || !(await savePendingAmong(ids))) return
    await openBatchPreview(ids)
  }, [checkedDocumentIds, savePendingAmong, openBatchPreview])

  const { startBatchExport } = batch
  const startExport = useCallback(async () => {
    const ids = Array.from(checkedDocumentIds)
    if (await savePendingAmong(ids)) await startBatchExport(ids)
  }, [checkedDocumentIds, savePendingAmong, startBatchExport])

  const closeValidationReport = useCallback(() => {
    setShowValidationReport(false)
    batchValidation.dismissReport()
  }, [batchValidation])

  const setDownloadOptions = useCallback((options: DownloadExportOptions) => {
    setDownloadOptionsState(options)
    saveDownloadExportOptions(options)
  }, [])

  const { showIssues, showFailure, close: closeSchemaPanel, run: runSchemaValidation } = schemaPanel
  const reportDownloadFailure = useCallback(
    (err: unknown, retry: () => void) => {
      const refusals = refusedExportIssues(err)
      if (!refusals) {
        showFailure({ message: exportFailureMessage('Téléchargement impossible', err), onRetry: retry })
        return
      }
      showIssues(refusals)
      toast(exportRefusedMessage(refusals.length), 'error')
    },
    [showIssues, showFailure, toast],
  )

  const downloadAllExported = useCallback(async () => {
    if (!batch.batchSummary || batch.batchSummary.exportedFilenames.length === 0) return
    const { exportedFilenames } = batch.batchSummary
    const attempt = async () => {
      closeSchemaPanel()
      try {
        await downloadAllExportedFiles(exportedFilenames, downloadOptions, setIsBatchDownloading)
      } catch (err) {
        reportDownloadFailure(err, () => void attempt())
      }
    }
    await attempt()
  }, [batch.batchSummary, downloadOptions, reportDownloadFailure, closeSchemaPanel])

  const downloadDialogue = useCallback(
    async (dialogue: UnityDialogueMetadata) => {
      const documentId = dialogueDocumentId(dialogue.filename)
      const attempt = async () => {
        closeSchemaPanel()
        if (!(await savePendingAmong([documentId]))) return
        try {
          await downloadPersistedUnityDialogue(
            documentId,
            dialogue.filename,
            downloadOptions,
            setIsBatchDownloading,
            dialogue.title,
          )
        } catch (err) {
          reportDownloadFailure(err, () => void attempt())
        }
      }
      await attempt()
    },
    [downloadOptions, reportDownloadFailure, savePendingAmong, closeSchemaPanel],
  )

  const validateDocumentSchema = useCallback(
    async (dialogue: UnityDialogueMetadata) => {
      const documentId = dialogueDocumentId(dialogue.filename)
      if (await savePendingAmong([documentId])) await runSchemaValidation(() => fetchDocumentVerdict(documentId), documentId)
    },
    [runSchemaValidation, savePendingAmong],
  )

  const addCheckedToCollection = useCallback(
    async (collectionId: string) => {
      if (!collectionId || checkedDocumentIds.size === 0) return false
      setIsAddingToCollection(true)
      try {
        await collectionsAPI.addDialoguesToCollection(collectionId, Array.from(checkedDocumentIds))
        await refreshCollections()
        toast(checkedDocumentIds.size > 1 ? 'Scènes ajoutées à la collection' : 'Scène ajoutée à la collection', 'success')
        return true
      } catch (err) {
        toast(getErrorMessage(err), 'error')
        return false
      } finally {
        setIsAddingToCollection(false)
      }
    },
    [checkedDocumentIds, refreshCollections, toast],
  )

  const createCollection = useCallback(
    async (payload: CollectionWritePayload) => {
      const created = await collectionsAPI.createCollection(payload)
      // « Nouvelle collection » avec des dialogues cochés crée la collection ET les y range,
      // en un geste, plutôt que d'exiger un second passage par « Ajouter à une collection ».
      const checkedIds = Array.from(checkedDocumentIds)
      if (checkedIds.length > 0) {
        await collectionsAPI.addDialoguesToCollection(created.id, checkedIds)
      }
      await refreshCollections()
      toast(
        checkedIds.length > 0 ? `Collection créée avec ${plural(checkedIds.length, 'scène')}` : 'Collection créée',
        'success',
      )
    },
    [checkedDocumentIds, refreshCollections, toast],
  )

  const updateCollection = useCallback(
    async (collectionId: string, payload: CollectionWritePayload) => {
      await collectionsAPI.updateCollection(collectionId, payload)
      await refreshCollections()
      toast('Collection mise à jour', 'success')
    },
    [refreshCollections, toast],
  )

  const deleteCollection = useCallback(
    async (collection: DialogueCollection) => {
      const result = await collectionsAPI.deleteCollection(collection.id)
      onCollectionDeleted?.(collection.id)
      await refreshCollections()
      const removed = result.removed_dialogue_count
      toast(
        `Collection « ${collection.name} » supprimée — ${plural(removed, 'scène')} ${removed > 1 ? 'retirées' : 'retirée'}`,
        'success',
      )
    },
    [onCollectionDeleted, refreshCollections, toast],
  )

  return useMemo(
    () => ({
      batch,
      batchValidation,
      batchPreview,
      schemaPanel,
      checkedCount: checkedDocumentIds.size,
      isChecked,
      setChecked,
      toggleSelectAll,
      allVisibleChecked,
      clearSelection: clearChecks,
      startValidate,
      startPreview,
      startExport,
      showValidationReport,
      closeValidationReport,
      openFromValidationReport: onOpenFromReport,
      downloadOptions,
      setDownloadOptions,
      showDownloadOptionsPanel,
      setShowDownloadOptionsPanel,
      showExportLogsPanel,
      setShowExportLogsPanel,
      isBatchDownloading,
      downloadAllExported,
      downloadDialogue,
      validateDocumentSchema,
      isAddingToCollection,
      addCheckedToCollection,
      createCollection,
      updateCollection,
      deleteCollection,
    }),
    [
      batch,
      batchValidation,
      batchPreview,
      schemaPanel,
      checkedDocumentIds,
      isChecked,
      setChecked,
      toggleSelectAll,
      allVisibleChecked,
      clearChecks,
      startValidate,
      startPreview,
      startExport,
      showValidationReport,
      closeValidationReport,
      onOpenFromReport,
      downloadOptions,
      setDownloadOptions,
      showDownloadOptionsPanel,
      showExportLogsPanel,
      isBatchDownloading,
      downloadAllExported,
      downloadDialogue,
      validateDocumentSchema,
      isAddingToCollection,
      addCheckedToCollection,
      createCollection,
      updateCollection,
      deleteCollection,
    ],
  )
}
