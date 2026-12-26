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
vi.mock('../utils/unityExportFile', () => ({ downloadUnityExport: vi.fn() }))

import { previewUnityDialogueExport } from '../api/dialogues'
import { useAuthStore } from '../store/authStore'
import { useGraphStore } from '../store/graphStore'
import { refusal, renderedExport } from '../testFixtures/unityExport'
import { EXPORT_VALIDATION_BLOCKED_MESSAGE } from '../utils/graphApiErrors'
import { downloadUnityExport } from '../utils/unityExportFile'
import { useSchemaValidationPanel } from './useSchemaValidationPanel'
import { useUnityExport } from './useUnityExport'

const initialAuthState = useAuthStore.getState()
const initialGraphState = useGraphStore.getState()
const toast = vi.fn()
const registerSuccessfulExport = vi.fn()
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

function renderExport() {
  return renderHook(() => {
    const panel = useSchemaValidationPanel()
    return { panel, ...useUnityExport(toast, panel, { registerSuccessfulExport }) }
  }).result
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(previewUnityDialogueExport).mockResolvedValue(RENDERED)
  saveDialogue.mockImplementation(async () => {
    useGraphStore.setState({ hasUnsavedChanges: false })
    return { success: true, filename: 'scene_a', json_content: '' }
  })
})

afterEach(() => {
  useAuthStore.setState(initialAuthState, true)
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
    expect(registerSuccessfulExport).toHaveBeenCalledExactlyOnceWith(RENDERED.json_content, 'scene_a.json')
    expect(toast).toHaveBeenCalledWith('Dialogue exporté : scene_a.json', 'success', 3000)
    expect(result.current.panel).toMatchObject({ isOpen: true, isLoading: false, isValid: true })
  })

  it('rien en attente : aucun enregistrement, le fichier est déjà à jour', async () => {
    openDialogue({ hasUnsavedChanges: false })
    const result = renderExport()
    await act(() => result.current.handleExportUnity())
    expect(saveDialogue).not.toHaveBeenCalled()
    expect(registerSuccessfulExport).toHaveBeenCalledTimes(1)
  })

  it('refus du schéma sur le fichier : rien n’est livré, les erreurs sont affichées', async () => {
    vi.mocked(previewUnityDialogueExport).mockResolvedValue(
      renderedExport({ validation: refusal('[nodes.0] id invalide', '[nodes.1] ligne trop longue') }),
    )
    openDialogue()

    const result = renderExport()
    await act(() => result.current.handleExportUnity())

    expect(registerSuccessfulExport).not.toHaveBeenCalled()
    expect(downloadUnityExport).not.toHaveBeenCalled()
    expect(toast).toHaveBeenCalledExactlyOnceWith(EXPORT_VALIDATION_BLOCKED_MESSAGE, 'error')
    expect(result.current.panel).toMatchObject({
      isOpen: true,
      isValid: false,
      errorCount: 2,
      errors: ['[nodes.0] id invalide', '[nodes.1] ligne trop longue'],
    })
  })

  it('enregistrement refusé : pas de rendu d’un fichier périmé, aucun export annoncé', async () => {
    saveDialogue.mockRejectedValue(new Error('Révision périmée'))
    openDialogue()

    const result = renderExport()
    await act(() => result.current.handleExportUnity())

    expect(previewUnityDialogueExport).not.toHaveBeenCalled()
    expect(registerSuccessfulExport).not.toHaveBeenCalled()
    expect(toast).toHaveBeenCalledExactlyOnceWith('Révision périmée', 'error')
    expect(result.current.panel.isOpen).toBe(false)
  })

  it('graphe vide : dit, sans appel', async () => {
    openDialogue({ nodes: [] })
    const result = renderExport()
    await act(() => result.current.handleExportUnity())
    expect(toast).toHaveBeenCalledExactlyOnceWith('Aucun nœud à exporter', 'warning')
    expect(previewUnityDialogueExport).not.toHaveBeenCalled()
  })
})

describe('useUnityExport — lecture seule', () => {
  it('invité : même rendu que pour un compte, téléchargé sur-le-champ, rien n’est écrit', async () => {
    useAuthStore.setState({ user: { role: 'guest' } } as never)
    openDialogue()

    const result = renderExport()
    await act(() => result.current.handleExportUnity())

    expect(saveDialogue).not.toHaveBeenCalled()
    expect(registerSuccessfulExport).toHaveBeenCalledWith(RENDERED.json_content, 'scene_a.json')
    expect(downloadUnityExport).toHaveBeenCalledExactlyOnceWith(RENDERED.json_content, 'scene_a.json')
  })

  it('dialogue d’un autre auteur : le rendu, sans enregistrement voué au refus', async () => {
    openDialogue({ canEditDocument: false })
    const result = renderExport()
    await act(() => result.current.handleExportUnity())
    expect(saveDialogue).not.toHaveBeenCalled()
    expect(registerSuccessfulExport).toHaveBeenCalledTimes(1)
  })
})

describe('useUnityExport — aperçu', () => {
  it('« Exporter » livre exactement le texte montré, sans nouveau rendu', async () => {
    openDialogue()
    const result = renderExport()
    await act(() => result.current.handlePreviewExport())
    expect(result.current.preview).toBe(RENDERED)
    expect(registerSuccessfulExport).not.toHaveBeenCalled()

    act(() => result.current.handleExportFromPreview())

    expect(previewUnityDialogueExport).toHaveBeenCalledTimes(1)
    expect(registerSuccessfulExport).toHaveBeenCalledExactlyOnceWith(RENDERED.json_content, 'scene_a.json')
    expect(result.current.preview).toBeNull()
  })

  it('refus du schéma : pas d’aperçu, les erreurs dans le panneau', async () => {
    vi.mocked(previewUnityDialogueExport).mockResolvedValue(renderedExport({ validation: refusal('id invalide') }))
    openDialogue()
    const result = renderExport()
    await act(() => result.current.handlePreviewExport())
    expect(result.current.preview).toBeNull()
    expect(result.current.panel).toMatchObject({ isOpen: true, errors: ['id invalide'] })
    expect(toast).toHaveBeenCalledExactlyOnceWith(EXPORT_VALIDATION_BLOCKED_MESSAGE, 'error')
  })

  it('fermer l’aperçu n’exporte rien', async () => {
    openDialogue()
    const result = renderExport()
    await act(() => result.current.handlePreviewExport())
    act(() => result.current.closePreview())
    expect(result.current.preview).toBeNull()
    expect(registerSuccessfulExport).not.toHaveBeenCalled()
  })
})
