/**
 * Story 20.26 lot C — gestes de lot de l'Accueil des scènes.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import * as collectionsAPI from '../api/collections'
import { batchValidateSync } from '../api/batchValidation'
import * as dialoguesAPI from '../api/dialogues'
import { useGraphStore } from '../store/graphStore'
import type { UnityDialogueMetadata } from '../types/api'
import { triggerBlobDownloadAsync } from '../utils/downloadBlob'
import { networkFailure } from '../testFixtures/apiErrors'
import { exportRefusedMessage } from '../utils/graphApiErrors'
import { renderedExport } from '../testFixtures/unityExport'
import { useDialogueBatchActions, type UseDialogueBatchActionsOptions } from './useDialogueBatchActions'
import { apiRefusal } from '../testFixtures/apiErrors'

vi.mock('../api/batchValidation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/batchValidation')>()),
  batchValidateSync: vi.fn(),
}))
vi.mock('../api/collections', () => ({
  createCollection: vi.fn(),
  updateCollection: vi.fn(),
  deleteCollection: vi.fn(),
  addDialoguesToCollection: vi.fn(),
}))

vi.mock('../api/dialogues', () => ({
  batchExportUnityDialogues: vi.fn(),
  batchPreviewUnityDialogues: vi.fn(),
  validateDocumentSchema: vi.fn(),
  batchDownloadUnityDialogues: vi.fn(),
  downloadUnityDialogue: vi.fn(),
}))
vi.mock('../utils/downloadBlob', () => ({
  triggerBlobDownloadAsync: vi.fn().mockResolvedValue(undefined),
  downloadWithProgress: vi.fn(async (fetchBlob: () => Promise<Blob>) => void (await fetchBlob())),
}))

const toast = vi.fn()

function setup(overrides: Partial<UseDialogueBatchActionsOptions> = {}) {
  const props: UseDialogueBatchActionsOptions = {
    toast,
    visibleDocumentIds: ['a', 'b', 'c'],
    listedDocumentIds: ['a', 'b', 'c', 'd'],
    onOpenFromReport: vi.fn(),
    refreshCollections: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  }
  const hook = renderHook((p: UseDialogueBatchActionsOptions) => useDialogueBatchActions(p), { initialProps: props })
  return { ...hook, props }
}

beforeEach(() => {
  window.localStorage.clear()
  useGraphStore.setState({ hasUnsavedChanges: false, documentId: null })
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('useDialogueBatchActions — sélection', () => {
  it('« Tout sélectionner » prend les affichés ; re-clic : plus rien', () => {
    const { result } = setup()
    act(() => result.current.toggleSelectAll())
    expect(result.current.checkedCount).toBe(3)
    expect(result.current.allVisibleChecked).toBe(true)
    act(() => result.current.toggleSelectAll())
    expect(result.current.checkedCount).toBe(0)
  })

  it('autant de cochés hors filtre que d’affichés : « Tout sélectionner » coche les affichés', () => {
    const { result, rerender, props } = setup({ visibleDocumentIds: ['a', 'b', 'c', 'd'] })
    act(() => {
      result.current.setChecked('c', true)
      result.current.setChecked('d', true)
    })
    rerender({ ...props, visibleDocumentIds: ['a', 'b'] })
    expect(result.current.allVisibleChecked).toBe(false)
    act(() => result.current.toggleSelectAll())
    expect(['a', 'b'].every((id) => result.current.isChecked(id))).toBe(true)
    expect(result.current.isChecked('c')).toBe(false)
  })

  it('un dialogue qui disparaît du listing quitte la sélection', () => {
    const { result, rerender, props } = setup({ listedDocumentIds: ['a', 'b', 'c'] })
    act(() => {
      result.current.setChecked('a', true)
      result.current.setChecked('b', true)
    })
    rerender({ ...props, listedDocumentIds: ['a', 'c'] })
    expect(result.current.checkedCount).toBe(1)
    expect(result.current.isChecked('a')).toBe(true)
  })

  it('aucune scène affichée : « Tout sélectionner » garde la sélection', () => {
    const { result, rerender, props } = setup()
    act(() => result.current.setChecked('a', true))
    rerender({ ...props, visibleDocumentIds: [] })
    act(() => result.current.toggleSelectAll())
    expect(result.current.isChecked('a')).toBe(true)
  })
})

describe('useDialogueBatchActions — export', () => {
  const saveDialogue = vi.fn()

  function openWithPendingText() {
    saveDialogue.mockImplementation(async () => {
      useGraphStore.setState({ hasUnsavedChanges: false })
      return { success: true, filename: 'b', json_content: '' }
    })
    useGraphStore.setState({ hasUnsavedChanges: true, documentId: 'b', saveDialogue })
    vi.mocked(dialoguesAPI.batchExportUnityDialogues).mockResolvedValue({
      exported: ['b.json'],
      failed: [],
      success: true,
    })
  }

  it('scène ouverte au texte en attente dans la sélection : enregistrée d’abord, sans avertir', async () => {
    openWithPendingText()
    vi.mocked(dialoguesAPI.batchExportUnityDialogues).mockImplementation(async () => {
      expect(useGraphStore.getState().hasUnsavedChanges).toBe(false)
      return { exported: ['b.json'], failed: [], success: true }
    })
    const { result } = setup()
    act(() => result.current.setChecked('b', true))
    await act(() => result.current.startExport())
    expect(saveDialogue).toHaveBeenCalledTimes(1)
    expect(result.current.batch.batchSummary?.exportedCount).toBe(1)
    expect(toast).not.toHaveBeenCalledWith(expect.anything(), 'warning')
  })

  it('elle n’est pas du lot : son enregistrement ne retient pas les autres', async () => {
    openWithPendingText()
    const { result } = setup()
    act(() => result.current.setChecked('a', true))
    await act(() => result.current.startExport())
    expect(saveDialogue).not.toHaveBeenCalled()
    expect(dialoguesAPI.batchExportUnityDialogues).toHaveBeenCalledTimes(1)
  })

  it('son enregistrement échoue : l’erreur est dite, aucun fichier périmé ne part', async () => {
    openWithPendingText()
    saveDialogue.mockRejectedValue(apiRefusal('Révision périmée'))
    const { result } = setup()
    act(() => result.current.setChecked('b', true))
    await act(() => result.current.startExport())
    expect(toast).toHaveBeenCalledExactlyOnceWith('Révision périmée', 'error')
    expect(dialoguesAPI.batchExportUnityDialogues).not.toHaveBeenCalled()
  })

  it('aperçu du lot : ouvert avec les rendus ; en échec, l’erreur dans la fenêtre', async () => {
    const { json_content, ...rendered } = renderedExport({ filename: 'a.json' })
    const lot = {
      dialogue_count: 1,
      total_size_bytes: rendered.size_bytes,
      items: [{ ...rendered, document_id: 'a', json_preview: json_content, json_preview_truncated: false }],
    }
    vi.mocked(dialoguesAPI.batchPreviewUnityDialogues).mockResolvedValueOnce(lot)
    const { result } = setup()
    act(() => result.current.setChecked('a', true))
    await act(() => result.current.startPreview())
    expect(result.current.batchPreview).toMatchObject({ isOpen: true, isLoading: false, error: null, preview: lot })

    vi.mocked(dialoguesAPI.batchPreviewUnityDialogues).mockRejectedValueOnce(apiRefusal('Serveur occupé'))
    await act(() => result.current.startPreview())
    expect(result.current.batchPreview).toMatchObject({ isOpen: true, error: { message: 'Aperçu impossible : serveur occupé.' }, preview: null })
    act(() => result.current.batchPreview.close())
    expect(result.current.batchPreview.isOpen).toBe(false)
  })

  it('valider ouvre le rapport ; le fermer le retire', async () => {
    vi.mocked(batchValidateSync).mockResolvedValue({
      items: [{ document_id: 'a', status: 'valid', issues: [], validated_at: '' }],
      cancelled: false, started_at: '', finished_at: '', valid_count: 1, invalid_count: 0, skipped_count: 0,
    })
    const { result } = setup()
    act(() => result.current.setChecked('a', true))
    await act(() => result.current.startValidate())
    expect(result.current.batchValidation.report?.valid_count).toBe(1)
    act(() => result.current.closeValidationReport())
    expect(result.current.batchValidation.report).toBeNull()
  })
})

describe('useDialogueBatchActions — téléchargement', () => {
  async function exported() {
    vi.mocked(dialoguesAPI.batchExportUnityDialogues).mockImplementation(async ({ document_ids }) => ({
      exported: document_ids.map((id) => `${id}.json`),
      failed: [],
    }) as never)
    vi.mocked(dialoguesAPI.batchDownloadUnityDialogues).mockResolvedValue(new Blob(['zip']))
    vi.mocked(dialoguesAPI.downloadUnityDialogue).mockResolvedValue(new Blob(['{}']))
    const hook = setup()
    act(() => hook.result.current.toggleSelectAll())
    await act(async () => hook.result.current.startExport())
    await vi.waitFor(() => expect(hook.result.current.batch.batchSummary?.exportedCount).toBe(3))
    return hook
  }

  it('« Tout télécharger » : un ZIP des fichiers exportés, aux options par défaut', async () => {
    const { result } = await exported()
    await act(() => result.current.downloadAllExported())
    expect(dialoguesAPI.batchDownloadUnityDialogues).toHaveBeenCalledExactlyOnceWith({
      filenames: ['a.json', 'b.json', 'c.json'],
      compression: 'deflate',
      filename_strategy: 'preserve',
    })
    expect(dialoguesAPI.downloadUnityDialogue).not.toHaveBeenCalled()
  })

  it('option « JSON individuel » : un téléchargement par fichier, sans ZIP', async () => {
    const { result } = await exported()
    act(() => result.current.setDownloadOptions({ ...result.current.downloadOptions, batchFormat: 'individual' }))
    await act(() => result.current.downloadAllExported())
    expect(vi.mocked(dialoguesAPI.downloadUnityDialogue).mock.calls).toEqual([['a'], ['b'], ['c']])
    expect(triggerBlobDownloadAsync).toHaveBeenCalledTimes(3)
    expect(dialoguesAPI.batchDownloadUnityDialogues).not.toHaveBeenCalled()
  })

  it('une scène au nom accentué : son identifiant, sans extension', async () => {
    vi.mocked(dialoguesAPI.downloadUnityDialogue).mockResolvedValue(new Blob(['{}']))
    const { result } = setup()
    await act(() => result.current.downloadDialogue({ filename: 'La_carte_refusée.json' } as UnityDialogueMetadata))
    expect(dialoguesAPI.downloadUnityDialogue).toHaveBeenCalledExactlyOnceWith('La_carte_refusée')
    expect(triggerBlobDownloadAsync).toHaveBeenCalledWith(expect.objectContaining({ filename: 'La_carte_refusée.json' }))
  })

  it('refusé par le schéma : les erreurs dans le panneau, rien n’est téléchargé', async () => {
    vi.mocked(dialoguesAPI.downloadUnityDialogue).mockRejectedValue({
      response: {
        status: 422,
        data: { error: { message: 'Refusé', details: { validation_errors: ['id invalide', 'ligne trop longue'] } } },
      },
    })
    const { result } = setup()
    await act(() => result.current.downloadDialogue({ filename: 'a.json' } as UnityDialogueMetadata))
    expect(triggerBlobDownloadAsync).not.toHaveBeenCalled()
    expect(toast).toHaveBeenCalledExactlyOnceWith(exportRefusedMessage(2), 'error')
    expect(result.current.schemaPanel).toMatchObject({
      isOpen: true,
      isValid: false,
      issues: [{ message: 'id invalide' }, { message: 'ligne trop longue' }],
    })
  })

  it('panne : dite avec « Réessayer », et le téléchargement n’est plus en cours', async () => {
    vi.mocked(dialoguesAPI.downloadUnityDialogue).mockRejectedValueOnce(networkFailure()).mockResolvedValueOnce(new Blob(['{}']))
    const { result } = setup()
    await act(() => result.current.downloadDialogue({ filename: 'a.json' } as UnityDialogueMetadata))
    expect(result.current.schemaPanel.failure?.message).toBe('Téléchargement impossible : serveur injoignable.')
    expect(result.current.isBatchDownloading).toBe(false)
    await act(async () => result.current.schemaPanel.failure!.onRetry())
    expect(result.current.schemaPanel.isOpen).toBe(false)
    expect(triggerBlobDownloadAsync).toHaveBeenCalledOnce()
  })
})

describe('useDialogueBatchActions — collections', () => {
  it('nouvelle collection avec 2 cochés : créée, remplie, toast « avec 2 scènes »', async () => {
    vi.mocked(collectionsAPI.createCollection).mockResolvedValue({
      id: 'col-1',
      name: 'Act I',
      description: null,
      icon: null,
      dialogue_ids: [],
      created_at: '',
      updated_at: '',
    } as unknown as collectionsAPI.DialogueCollection)
    vi.mocked(collectionsAPI.addDialoguesToCollection).mockResolvedValue(
      undefined as unknown as Awaited<ReturnType<typeof collectionsAPI.addDialoguesToCollection>>,
    )
    const { result, props } = setup()
    act(() => {
      result.current.setChecked('a', true)
      result.current.setChecked('c', true)
    })
    await act(() => result.current.createCollection({ name: 'Act I', description: null, icon: null }))
    expect(collectionsAPI.addDialoguesToCollection).toHaveBeenCalledWith('col-1', ['a', 'c'])
    expect(props.refreshCollections).toHaveBeenCalled()
    expect(toast).toHaveBeenCalledWith('Collection créée avec 2 scènes', 'success')
  })

  it('création en échec : l’erreur remonte (affichée par le formulaire), rien n’est rechargé', async () => {
    vi.mocked(collectionsAPI.createCollection).mockRejectedValue(new Error('Nom déjà pris'))
    const { result, props } = setup()
    await expect(result.current.createCollection({ name: 'X', description: null, icon: null })).rejects.toThrow(
      'Nom déjà pris',
    )
    expect(props.refreshCollections).not.toHaveBeenCalled()
  })

  it('modifier : l’API est appelée, la liste des collections relue, toast', async () => {
    vi.mocked(collectionsAPI.updateCollection).mockResolvedValue({} as Awaited<ReturnType<typeof collectionsAPI.updateCollection>>)
    const { result, props } = setup()
    await act(() => result.current.updateCollection('c1', { name: 'Act II', description: null, icon: null }))
    expect(collectionsAPI.updateCollection).toHaveBeenCalledWith('c1', { name: 'Act II', description: null, icon: null })
    expect(props.refreshCollections).toHaveBeenCalledTimes(1)
    expect(toast).toHaveBeenCalledWith('Collection mise à jour', 'success')
  })

  it('supprimer : la liste est prévenue (filtre levé), toast du nombre retiré', async () => {
    vi.mocked(collectionsAPI.deleteCollection).mockResolvedValue({ removed_dialogue_count: 3 } as Awaited<
      ReturnType<typeof collectionsAPI.deleteCollection>
    >)
    const onCollectionDeleted = vi.fn()
    const { result } = setup({ onCollectionDeleted })
    await act(() =>
      result.current.deleteCollection({ id: 'col-1', name: 'Act I' } as collectionsAPI.DialogueCollection),
    )
    expect(onCollectionDeleted).toHaveBeenCalledWith('col-1')
    expect(toast).toHaveBeenCalledWith('Collection « Act I » supprimée — 3 scènes retirées', 'success')
  })

  it('ajouter la sélection à une collection', async () => {
    vi.mocked(collectionsAPI.addDialoguesToCollection).mockResolvedValue(
      undefined as unknown as Awaited<ReturnType<typeof collectionsAPI.addDialoguesToCollection>>,
    )
    const { result } = setup()
    act(() => result.current.setChecked('b', true))
    let added = false
    await act(async () => {
      added = await result.current.addCheckedToCollection('col-9')
    })
    expect(added).toBe(true)
    expect(collectionsAPI.addDialoguesToCollection).toHaveBeenCalledWith('col-9', ['b'])
    expect(toast).toHaveBeenCalledWith('Scène ajoutée à la collection', 'success')
  })
})
