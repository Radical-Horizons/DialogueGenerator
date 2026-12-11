/**
 * Story 20.26 lot C — gestes de lot partagés par la liste de la section Éditer et l'Accueil.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import * as collectionsAPI from '../api/collections'
import * as dialoguesAPI from '../api/dialogues'
import { useGraphStore } from '../store/graphStore'
import { BATCH_UNSAVED_WARNING, useDialogueBatchActions, type UseDialogueBatchActionsOptions } from './useDialogueBatchActions'

vi.mock('../api/collections', () => ({
  createCollection: vi.fn(),
  updateCollection: vi.fn(),
  deleteCollection: vi.fn(),
  addDialoguesToCollection: vi.fn(),
}))

vi.mock('../api/dialogues', () => ({
  batchExportUnityDialogues: vi.fn(),
}))

const toast = vi.fn()

function setup(overrides: Partial<UseDialogueBatchActionsOptions> = {}) {
  const props: UseDialogueBatchActionsOptions = {
    toast,
    visibleDocumentIds: ['a', 'b', 'c'],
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

  it('sans listing transmis (section Éditer) : la sélection n’est jamais élaguée', () => {
    const { result, rerender, props } = setup()
    act(() => result.current.setChecked('a', true))
    rerender({ ...props, visibleDocumentIds: [] })
    expect(result.current.isChecked('a')).toBe(true)
  })
})

describe('useDialogueBatchActions — export', () => {
  it('scène ouverte non enregistrée dans la sélection : avertissement, aucun export', () => {
    useGraphStore.setState({ hasUnsavedChanges: true, documentId: 'b' })
    const { result } = setup()
    act(() => result.current.setChecked('b', true))
    act(() => result.current.startExport())
    expect(toast).toHaveBeenCalledWith(BATCH_UNSAVED_WARNING, 'warning')
    expect(dialoguesAPI.batchExportUnityDialogues).not.toHaveBeenCalled()
  })

  it('valider ouvre le rapport ; le fermer le retire', () => {
    const { result } = setup()
    act(() => result.current.setChecked('a', true))
    act(() => result.current.startValidate())
    expect(result.current.showValidationReport).toBe(true)
    act(() => result.current.closeValidationReport())
    expect(result.current.showValidationReport).toBe(false)
  })
})

describe('useDialogueBatchActions — collections', () => {
  it('nouvelle collection avec 2 cochés : créée, remplie, toast « avec 2 dialogues »', async () => {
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
    expect(toast).toHaveBeenCalledWith('Collection créée avec 2 dialogues', 'success')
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
    expect(toast).toHaveBeenCalledWith('Collection « Act I » supprimée — 3 dialogues retirés', 'success')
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
    expect(toast).toHaveBeenCalledWith('Dialogues ajoutés à la collection', 'success')
  })
})
