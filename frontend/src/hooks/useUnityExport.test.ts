/**
 * « Export Unity » et son aperçu : un seul rendu, celui du serveur sur le document enregistré. Ce
 * qui est validé, montré et livré est le même texte, et un refus du schéma ne livre jamais rien.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { Node } from 'reactflow'

vi.mock('../api/dialogues', () => ({
  previewUnityDialogueExport: vi.fn(),
  validateDocumentSchema: vi.fn(),
}))

import { previewUnityDialogueExport } from '../api/dialogues'
import { useGraphStore } from '../store/graphStore'
import { refusal, renderedExport } from '../testFixtures/unityExport'
import { apiRefusal, networkFailure } from '../testFixtures/apiErrors'
import { EMPTY_SCENE_EXPORT_MESSAGE, exportRefusedMessage } from '../utils/graphApiErrors'
import { useSchemaValidationPanel } from './useSchemaValidationPanel'
import { useUnityExport } from './useUnityExport'

const initialGraphState = useGraphStore.getState()
const toast = vi.fn()
const deliverExport = vi.fn()
const saveDialogue = vi.fn()
const RENDERED = renderedExport()

function openDialogue(overrides: Record<string, unknown> = {}) {
  useGraphStore.setState({
    nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: {} } as Node],
    edges: [],
    documentId: 'scene_a',
    dialogueMetadata: { title: 'Scène A', filename: 'scene_a', node_count: 1, edge_count: 0 },
    hasUnsavedChanges: true,
    isSaving: false,
    canEditDocument: true,
    saveDialogue,
    ...overrides,
  } as never)
}

/** Panneau de l'éditeur : il suit la scène ouverte. */
function renderSceneExport(scene: string) {
  return renderHook(
    ({ scope }) => {
      const panel = useSchemaValidationPanel(scope)
      return { panel, ...useUnityExport(toast, panel, { deliverExport }) }
    },
    { initialProps: { scope: scene } },
  )
}

function renderExport() {
  return renderHook(() => {
    const panel = useSchemaValidationPanel()
    return { panel, ...useUnityExport(toast, panel, { deliverExport }) }
  }).result
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(previewUnityDialogueExport).mockResolvedValue(RENDERED)
  deliverExport.mockResolvedValue('scene_a.json')
  saveDialogue.mockImplementation(async () => {
    useGraphStore.setState({ hasUnsavedChanges: false })
    return { success: true, filename: 'scene_a', json_content: '' }
  })
})

afterEach(() => {
  useGraphStore.setState(initialGraphState, true)
})

describe('useUnityExport — Export Unity', () => {
  it('enregistre ce qui attend, puis livre le rendu du serveur tel quel', async () => {
    const order: string[] = []
    saveDialogue.mockImplementation(async () => {
      order.push('save')
      useGraphStore.setState({ hasUnsavedChanges: false })
      return { success: true, filename: 'scene_a', json_content: '' }
    })
    vi.mocked(previewUnityDialogueExport).mockImplementation(async () => {
      order.push('render')
      return RENDERED
    })
    openDialogue()

    const result = renderExport()
    await act(() => result.current.handleExportUnity())

    expect(order).toEqual(['save', 'render'])
    expect(previewUnityDialogueExport).toHaveBeenCalledExactlyOnceWith('scene_a')
    expect(deliverExport).toHaveBeenCalledExactlyOnceWith(RENDERED.json_content, 'scene_a.json')
    expect(toast).toHaveBeenCalledExactlyOnceWith('Scène exportée : scene_a.json', 'success', 3000)
    // Conforme : rien à lire, le panneau reste fermé.
    expect(result.current.panel.isOpen).toBe(false)
  })

  it('« exportée » attend que le fichier soit parti ; téléchargement refusé : dit, jamais annoncé exporté', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    openDialogue({ hasUnsavedChanges: false })
    const result = renderExport()
    let sent: (filename: string) => void = () => undefined
    deliverExport.mockReturnValueOnce(new Promise((resolve) => { sent = resolve }))
    let exporting: Promise<void> = Promise.resolve()
    await act(async () => { exporting = result.current.handleExportUnity() })
    expect(deliverExport).toHaveBeenCalledTimes(1)
    expect(toast).not.toHaveBeenCalled()
    await act(async () => {
      sent('scene_a.json')
      await exporting
    })
    expect(toast).toHaveBeenCalledExactlyOnceWith('Scène exportée : scene_a.json', 'success', 3000)

    toast.mockClear()
    deliverExport.mockRejectedValueOnce(new Error('bloqué'))
    await act(() => result.current.handleExportUnity())
    expect(toast).toHaveBeenCalledExactlyOnceWith('Téléchargement impossible. Réessayer.', 'error')
  })

  it('conforme avec avertissements : le fichier part, le panneau les montre', async () => {
    const validation = { ...RENDERED.validation, warnings: [{ message: 'titre absent' }] } as typeof RENDERED.validation
    vi.mocked(previewUnityDialogueExport).mockResolvedValue(renderedExport({ validation }))
    openDialogue({ hasUnsavedChanges: false })
    const result = renderExport()
    await act(() => result.current.handleExportUnity())
    expect(deliverExport).toHaveBeenCalledTimes(1)
    expect(result.current.panel).toMatchObject({ isOpen: true, isLoading: false, isValid: true, warnings: [{ message: 'titre absent' }] })
  })

  it('erreurs d’un essai précédent encore affichées : un export conforme referme le panneau', async () => {
    vi.mocked(previewUnityDialogueExport).mockResolvedValueOnce(renderedExport({ validation: refusal('id invalide') }))
    openDialogue({ hasUnsavedChanges: false })
    const result = renderExport()
    await act(() => result.current.handleExportUnity())
    expect(result.current.panel.isOpen).toBe(true)
    await act(() => result.current.handleExportUnity())
    expect(result.current.panel).toMatchObject({ isOpen: false, issues: [] })
  })

  it('rien en attente : aucun enregistrement, le fichier est déjà à jour', async () => {
    openDialogue({ hasUnsavedChanges: false })
    const result = renderExport()
    await act(() => result.current.handleExportUnity())
    expect(saveDialogue).not.toHaveBeenCalled()
    expect(deliverExport).toHaveBeenCalledTimes(1)
  })

  it('refus du schéma sur le fichier : rien n’est livré, les erreurs sont affichées', async () => {
    vi.mocked(previewUnityDialogueExport).mockResolvedValue(
      renderedExport({ validation: refusal('[nodes.0] id invalide', '[nodes.1] ligne trop longue') }),
    )
    openDialogue()

    const result = renderExport()
    await act(() => result.current.handleExportUnity())

    expect(deliverExport).not.toHaveBeenCalled()
    expect(toast).toHaveBeenCalledExactlyOnceWith(exportRefusedMessage(2), 'error')
    expect(result.current.panel).toMatchObject({
      isOpen: true,
      isValid: false,
      issues: [{ message: '[nodes.0] id invalide' }, { message: '[nodes.1] ligne trop longue' }],
      failure: null,
    })
  })

  it('enregistrement refusé : pas de rendu d’un fichier périmé, aucun export annoncé', async () => {
    saveDialogue.mockRejectedValue(apiRefusal('Révision périmée'))
    openDialogue()

    const result = renderExport()
    await act(() => result.current.handleExportUnity())

    expect(previewUnityDialogueExport).not.toHaveBeenCalled()
    expect(deliverExport).not.toHaveBeenCalled()
    expect(toast).not.toHaveBeenCalled()
    expect(result.current.panel).toMatchObject({
      isOpen: true,
      issues: [],
      failure: { message: 'Export impossible : révision périmée.' },
    })
  })

  it('autre scène ouverte : la panne de la précédente se ferme avec elle, son verdict tardif se perd', async () => {
    vi.mocked(previewUnityDialogueExport).mockRejectedValueOnce(networkFailure())
    openDialogue({ hasUnsavedChanges: false })
    const { result, rerender } = renderSceneExport('scene_a')
    await act(() => result.current.handleExportUnity())
    expect(result.current.panel.failure).not.toBeNull()
    rerender({ scope: 'scene_b' })
    expect(result.current.panel).toMatchObject({ isOpen: false, failure: null })

    rerender({ scope: 'scene_a' })
    let answer: (value: typeof RENDERED) => void = () => undefined
    vi.mocked(previewUnityDialogueExport).mockReturnValueOnce(new Promise((resolve) => { answer = resolve }))
    let exporting: Promise<void> = Promise.resolve()
    act(() => { exporting = result.current.handleExportUnity() })
    useGraphStore.setState({ documentId: 'scene_b' })
    rerender({ scope: 'scene_b' })
    await act(async () => {
      answer(RENDERED)
      await exporting
    })
    expect(result.current.panel.isOpen).toBe(false)
    expect(deliverExport).not.toHaveBeenCalled()

    await act(async () => {
      let verdict: (value: typeof RENDERED.validation) => void = () => undefined
      const running = result.current.panel.run(() => new Promise((resolve) => { verdict = resolve }))
      rerender({ scope: 'scene_c' })
      verdict(refusal())
      await running
    })
    expect(result.current.panel.isOpen).toBe(false)
  })

  it('panne : le panneau la dit, aucune erreur comptée ; « Réessayer » livre le fichier', async () => {
    vi.mocked(previewUnityDialogueExport).mockRejectedValueOnce(networkFailure())
    openDialogue()
    const result = renderExport()
    await act(() => result.current.handleExportUnity())
    expect(result.current.panel.failure?.message).toBe('Export impossible : serveur injoignable.')
    expect(deliverExport).not.toHaveBeenCalled()

    await act(async () => result.current.panel.failure!.onRetry())
    expect(result.current.panel).toMatchObject({ isValid: true, failure: null })
    expect(deliverExport).toHaveBeenCalledExactlyOnceWith(RENDERED.json_content, 'scene_a.json')
  })

  it('graphe vide : dit, sans appel', async () => {
    openDialogue({ nodes: [] })
    const result = renderExport()
    await act(() => result.current.handleExportUnity())
    expect(toast).toHaveBeenCalledExactlyOnceWith(EMPTY_SCENE_EXPORT_MESSAGE, 'warning')
    expect(previewUnityDialogueExport).not.toHaveBeenCalled()
  })
})

describe('useUnityExport — lecture seule', () => {
  it('dialogue d’un autre auteur : le rendu, sans enregistrement voué au refus', async () => {
    openDialogue({ canEditDocument: false })
    const result = renderExport()
    await act(() => result.current.handleExportUnity())
    expect(saveDialogue).not.toHaveBeenCalled()
    expect(deliverExport).toHaveBeenCalledTimes(1)
  })
})

describe('useUnityExport — aperçu', () => {
  it('« Exporter » livre exactement le texte montré, sans nouveau rendu', async () => {
    openDialogue()
    const result = renderExport()
    await act(() => result.current.handlePreviewExport())
    expect(result.current.preview).toBe(RENDERED)
    expect(deliverExport).not.toHaveBeenCalled()

    act(() => result.current.handleExportFromPreview())

    expect(previewUnityDialogueExport).toHaveBeenCalledTimes(1)
    expect(deliverExport).toHaveBeenCalledExactlyOnceWith(RENDERED.json_content, 'scene_a.json')
    expect(result.current.preview).toBeNull()
  })

  it('refus du schéma : pas d’aperçu, les erreurs dans le panneau', async () => {
    vi.mocked(previewUnityDialogueExport).mockResolvedValue(renderedExport({ validation: refusal('id invalide') }))
    openDialogue()
    const result = renderExport()
    await act(() => result.current.handlePreviewExport())
    expect(result.current.preview).toBeNull()
    expect(result.current.panel).toMatchObject({ isOpen: true, issues: [{ message: 'id invalide' }] })
    expect(toast).toHaveBeenCalledExactlyOnceWith(exportRefusedMessage(1), 'error')
  })

  it('fermer l’aperçu n’exporte rien', async () => {
    openDialogue()
    const result = renderExport()
    await act(() => result.current.handlePreviewExport())
    act(() => result.current.closePreview())
    expect(result.current.preview).toBeNull()
    expect(deliverExport).not.toHaveBeenCalled()
  })
})
