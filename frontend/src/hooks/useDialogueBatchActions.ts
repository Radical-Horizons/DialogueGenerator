/**
 * Gestes de lot d'une liste de dialogues (story 20.26 lot C) : sélection, validation, aperçu,
 * export et ses options, téléchargement, journal, collections (créer avec la sélection,
 * modifier, supprimer, ajouter la sélection), ouverture depuis le rapport de validation.
 * Une seule logique pour la liste de la section Éditer (`UnityDialogueList`) et l'Accueil des
 * scènes (`SceneHome`) ; les fenêtres qui vont avec : `DialogueBatchDialogs`.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import * as collectionsAPI from '../api/collections'
import type { CollectionWritePayload, DialogueCollection } from '../api/collections'
import type { UseToastFn } from '../components/shared'
import { useGraphStore } from '../store/graphStore'
import type { UnityDialogueMetadata } from '../types/api'
import { getErrorMessage } from '../types/errors'
import {
  loadDownloadExportOptions,
  saveDownloadExportOptions,
  type DownloadExportOptions,
} from '../utils/downloadExportOptions'
import { getDialogueDisplayTitle, normalizeDialogueFilenameKey } from '../utils/formatDialogueTitle'
import { downloadAllExportedFiles, downloadPersistedUnityDialogue } from '../utils/unityExportDownload'
import { toDocumentId, useBatchUnityExport, type UseBatchUnityExportResult } from './useBatchUnityExport'
import { useBatchDialogueValidation, type UseBatchDialogueValidationResult } from './useBatchDialogueValidation'
import { useDocumentSchemaValidation } from './useDocumentSchemaValidation'
import { useUnityExportPreview, type UseUnityExportPreviewResult } from './useUnityExportPreview'

export const BATCH_UNSAVED_WARNING =
  'Le dialogue ouvert a des modifications non sauvegardées. Sauvegardez avant de l’inclure dans l’export batch.'

// La liste n'a pas de panneau de schéma pour l'aperçu de lot, ni de bandeau de téléchargement :
// constantes de module, pour que le hook d'aperçu ne reçoive pas de nouvelles fonctions à chaque rendu.
const NO_SCHEMA_PANEL = {
  setShowSchemaValidationPanel: () => undefined,
  setSchemaValidationLoading: () => undefined,
  setSchemaValidationIsValid: () => undefined,
  setSchemaValidationErrors: () => undefined,
  setSchemaValidationErrorCount: () => undefined,
  setSchemaValidationWarnings: () => undefined,
  setSchemaValidationStructuredErrors: () => undefined,
}
const NO_DOWNLOAD_BANNER = { registerSuccessfulExport: () => undefined }

function plural(count: number, word: string): string {
  return `${count} ${word}${count > 1 ? 's' : ''}`
}

export interface UseDialogueBatchActionsOptions {
  toast: UseToastFn
  /** Ids des dialogues affichés (filtres compris) : ce que prend « Tout sélectionner ». */
  visibleDocumentIds: string[]
  /**
   * Ids de tout le listing : un dialogue qui en disparaît quitte la sélection. Absent : la
   * sélection n'est jamais élaguée (liste de la section Éditer, comportement d'origine).
   */
  listedDocumentIds?: string[]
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
  batchPreview: UseUnityExportPreviewResult
  docSchemaValidation: ReturnType<typeof useDocumentSchemaValidation>
  checkedCount: number
  isChecked: (documentId: string) => boolean
  setChecked: (documentId: string, checked: boolean) => void
  /** Tout ce qui est affiché ; tout est déjà coché : plus rien. */
  toggleSelectAll: () => void
  allVisibleChecked: boolean
  clearSelection: () => void
  startValidate: () => void
  startPreview: () => Promise<void>
  startExport: () => void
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
  validateDocumentSchema: (dialogue: UnityDialogueMetadata) => void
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
  const docSchemaValidation = useDocumentSchemaValidation()
  const batchPreview = useUnityExportPreview(toast, NO_SCHEMA_PANEL, NO_DOWNLOAD_BANNER)
  const [showValidationReport, setShowValidationReport] = useState(false)
  const [downloadOptions, setDownloadOptionsState] = useState<DownloadExportOptions>(() =>
    loadDownloadExportOptions(),
  )
  const [showDownloadOptionsPanel, setShowDownloadOptionsPanel] = useState(false)
  const [showExportLogsPanel, setShowExportLogsPanel] = useState(false)
  const [isBatchDownloading, setIsBatchDownloading] = useState(false)
  const [isAddingToCollection, setIsAddingToCollection] = useState(false)
  const hasUnsavedChanges = useGraphStore((s) => s.hasUnsavedChanges)
  const openDocumentId = useGraphStore((s) => s.documentId)
  const openFilename = useGraphStore((s) => s.dialogueMetadata.filename)

  const { checkedDocumentIds, setCheckedDocumentIds } = batch

  const listedKey = listedDocumentIds ? listedDocumentIds.join('\u0000') : null
  useEffect(() => {
    if (listedKey === null || checkedDocumentIds.size === 0) return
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

  const startValidate = useCallback(() => {
    const ids = Array.from(checkedDocumentIds)
    if (ids.length === 0) return
    setShowValidationReport(true)
    void batchValidation.startBatchValidation(ids)
  }, [checkedDocumentIds, batchValidation])

  const startPreview = useCallback(async () => {
    const ids = Array.from(checkedDocumentIds)
    if (ids.length === 0) return
    await batchPreview.handleBatchPreviewExport(ids)
  }, [checkedDocumentIds, batchPreview])

  const startExport = useCallback(() => {
    const ids = Array.from(checkedDocumentIds)
    const currentDocKey = normalizeDialogueFilenameKey(openDocumentId ?? openFilename ?? '')
    if (
      hasUnsavedChanges &&
      currentDocKey &&
      ids.some((id) => normalizeDialogueFilenameKey(id) === currentDocKey)
    ) {
      toast(BATCH_UNSAVED_WARNING, 'warning')
      return
    }
    void batch.startBatchExport(ids)
  }, [batch, checkedDocumentIds, hasUnsavedChanges, openDocumentId, openFilename, toast])

  const closeValidationReport = useCallback(() => {
    setShowValidationReport(false)
    batchValidation.dismissReport()
  }, [batchValidation])

  const setDownloadOptions = useCallback((options: DownloadExportOptions) => {
    setDownloadOptionsState(options)
    saveDownloadExportOptions(options)
  }, [])

  const downloadAllExported = useCallback(async () => {
    if (!batch.batchSummary || batch.batchSummary.exportedFilenames.length === 0) return
    try {
      await downloadAllExportedFiles(batch.batchSummary.exportedFilenames, downloadOptions, setIsBatchDownloading)
    } catch (err) {
      toast(`Erreur téléchargement : ${err instanceof Error ? err.message : String(err)}`, 'error')
    }
  }, [batch.batchSummary, downloadOptions, toast])

  const downloadDialogue = useCallback(
    async (dialogue: UnityDialogueMetadata) => {
      try {
        await downloadPersistedUnityDialogue(
          toDocumentId(dialogue.filename),
          dialogue.filename,
          downloadOptions,
          setIsBatchDownloading,
          dialogue.title,
        )
      } catch (err) {
        toast(`Erreur téléchargement : ${err instanceof Error ? err.message : String(err)}`, 'error')
      }
    },
    [downloadOptions, toast],
  )

  const { validateDocument } = docSchemaValidation
  const validateDocumentSchema = useCallback(
    (dialogue: UnityDialogueMetadata) => {
      void validateDocument(toDocumentId(dialogue.filename), getDialogueDisplayTitle(dialogue))
    },
    [validateDocument],
  )

  const addCheckedToCollection = useCallback(
    async (collectionId: string) => {
      if (!collectionId || checkedDocumentIds.size === 0) return false
      setIsAddingToCollection(true)
      try {
        await collectionsAPI.addDialoguesToCollection(collectionId, Array.from(checkedDocumentIds))
        await refreshCollections()
        toast('Dialogues ajoutés à la collection', 'success')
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
        checkedIds.length > 0 ? `Collection créée avec ${plural(checkedIds.length, 'dialogue')}` : 'Collection créée',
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
        `Collection « ${collection.name} » supprimée — ${removed} dialogue${removed !== 1 ? 's' : ''} retiré${removed !== 1 ? 's' : ''}`,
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
      docSchemaValidation,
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
      docSchemaValidation,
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
