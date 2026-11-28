/**
 * Export Unity depuis le graphe : un document déjà sur disque se sauvegarde par
 * révision (PUT /documents/{id}) — `save-and-write` ne crée que des documents neufs
 * et répond 409 `canonical_revision_required` sur un fichier existant.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import type { Node } from 'reactflow'

vi.mock('../api/graph', () => ({
  validateSchema: vi.fn(),
  saveGraphAndWrite: vi.fn(),
  previewGraphExport: vi.fn(),
}))
vi.mock('../api/dialogues', () => ({
  previewUnityDialogueExport: vi.fn(),
}))
vi.mock('../utils/buildGraphApiPayload', () => ({
  buildGraphSchemaApiPayload: vi.fn(() => ({ nodes: [], edges: [] })),
}))
vi.mock('../components/graph/graphEditorStandalone', () => ({
  downloadUnityExport: vi.fn(),
}))

import * as graphAPI from '../api/graph'
import { previewUnityDialogueExport } from '../api/dialogues'
import { useGraphStore } from '../store/graphStore'
import { useAuthStore } from '../store/authStore'
import { downloadUnityExport } from '../components/graph/graphEditorStandalone'
import { useUnityExport, type UnityExportSchemaState } from './useUnityExport'
import { useUnityExportPreview } from './useUnityExportPreview'

const schemaState: UnityExportSchemaState = {
  setShowSchemaValidationPanel: vi.fn(),
  setSchemaValidationLoading: vi.fn(),
  setSchemaValidationIsValid: vi.fn(),
  setSchemaValidationErrors: vi.fn(),
  setSchemaValidationErrorCount: vi.fn(),
  setSchemaValidationWarnings: vi.fn(),
  setSchemaValidationStructuredErrors: vi.fn(),
}

const toast = vi.fn()
const registerSuccessfulExport = vi.fn()
const saveDialogue = vi.fn()
const EXPORTED = '{"schemaVersion":"1.1.0","nodes":[]}'
const SERVER_RENDERED = '{"schemaVersion":"1.1.0","nodes":[{"id":"START","line":"rendu serveur"}]}'

function setGraph(documentId: string | null) {
  useGraphStore.setState({
    nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: {} } as Node],
    edges: [],
    documentId,
    document: documentId ? { schemaVersion: '1.1.0', nodes: [] } : null,
    dialogueMetadata: { ...useGraphStore.getState().dialogueMetadata, filename: documentId ?? '' },
    saveDialogue,
    exportToUnity: () => EXPORTED,
  } as never)
}

function renderExport() {
  return renderHook(() => useUnityExport(toast, schemaState, { registerSuccessfulExport })).result
}

describe('useUnityExport', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(graphAPI.validateSchema).mockResolvedValue({
      is_valid: true,
      errors: [],
      error_count: 0,
      warnings: [],
      structured_errors: [],
    } as never)
    vi.mocked(previewUnityDialogueExport).mockResolvedValue({ json_content: SERVER_RENDERED } as never)
  })

  it('document existant : sauvegarde par révision, sans save-and-write (régression 409 canonical_revision_required)', async () => {
    saveDialogue.mockResolvedValue({ success: true, filename: 'scene_a' })
    setGraph('scene_a')

    const result = renderExport()
    await act(() => result.current.handleExportUnity())

    expect(saveDialogue).toHaveBeenCalledTimes(1)
    expect(graphAPI.saveGraphAndWrite).not.toHaveBeenCalled()
    expect(registerSuccessfulExport).toHaveBeenCalledWith(SERVER_RENDERED, 'scene_a')
    expect(toast).toHaveBeenCalledWith('Dialogue exporté : scene_a', 'success', 3000)
  })

  it('document existant : le fichier servi est le rendu serveur normalisé du document sauvegardé, pas exportToUnity (golden 20.1)', async () => {
    const order: string[] = []
    saveDialogue.mockImplementation(async () => {
      order.push('save')
      return { success: true, filename: 'scene_a' }
    })
    vi.mocked(previewUnityDialogueExport).mockImplementation(async () => {
      order.push('preview')
      return { json_content: SERVER_RENDERED } as never
    })
    setGraph('scene_a')

    const result = renderExport()
    await act(() => result.current.handleExportUnity())

    expect(order).toEqual(['save', 'preview'])
    expect(previewUnityDialogueExport).toHaveBeenCalledWith('scene_a')
    expect(registerSuccessfulExport).not.toHaveBeenCalledWith(EXPORTED, expect.anything())
  })

  it('graphe neuf : save-and-write crée le document', async () => {
    vi.mocked(graphAPI.saveGraphAndWrite).mockResolvedValue({
      success: true,
      filename: 'nouveau.json',
      json_content: EXPORTED,
    } as never)
    setGraph(null)

    const result = renderExport()
    await act(() => result.current.handleExportUnity())

    expect(saveDialogue).not.toHaveBeenCalled()
    expect(graphAPI.saveGraphAndWrite).toHaveBeenCalledTimes(1)
    expect(registerSuccessfulExport).toHaveBeenCalledWith(EXPORTED, 'nouveau.json')
  })

  it('sauvegarde refusée : aucun export annoncé', async () => {
    saveDialogue.mockRejectedValue(new Error('Révision périmée'))
    setGraph('scene_a')

    const result = renderExport()
    await act(() => result.current.handleExportUnity())

    expect(registerSuccessfulExport).not.toHaveBeenCalled()
    expect(toast).toHaveBeenCalledWith(expect.any(String), 'error')
    expect(toast).not.toHaveBeenCalledWith(expect.stringContaining('exporté'), 'success', 3000)
  })
})

describe('useUnityExport — invité (lecture seule)', () => {
  const initialAuthState = useAuthStore.getState()

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(graphAPI.validateSchema).mockResolvedValue({
      is_valid: true,
      errors: [],
      error_count: 0,
      warnings: [],
      structured_errors: [],
    } as never)
    vi.mocked(previewUnityDialogueExport).mockResolvedValue({ json_content: SERVER_RENDERED } as never)
    useAuthStore.setState({ user: { role: 'guest' } } as never)
  })

  afterEach(() => {
    useAuthStore.setState(initialAuthState, true)
  })

  it('livre la même copie serveur que pour un compte, sans rien écrire', async () => {
    setGraph('scene_a')

    const result = renderExport()
    await act(() => result.current.handleExportUnity())

    expect(previewUnityDialogueExport).toHaveBeenCalledWith('scene_a')
    expect(registerSuccessfulExport).toHaveBeenCalledWith(SERVER_RENDERED, 'scene_a')
    expect(downloadUnityExport).toHaveBeenCalledWith(SERVER_RENDERED, 'scene_a')
    expect(saveDialogue).not.toHaveBeenCalled()
    expect(graphAPI.saveGraphAndWrite).not.toHaveBeenCalled()
  })

  it('« Exporter » de l’aperçu n’écrit pas non plus', async () => {
    vi.mocked(graphAPI.previewGraphExport).mockResolvedValue({ schema_valid: true } as never)
    setGraph('scene_a')

    const { result } = renderHook(() =>
      useUnityExportPreview(toast, schemaState, { registerSuccessfulExport }),
    )
    await act(() => result.current.handlePreviewExport())
    await act(() => result.current.handleExportFromPreview())

    expect(saveDialogue).not.toHaveBeenCalled()
    expect(graphAPI.saveGraphAndWrite).not.toHaveBeenCalled()
    expect(registerSuccessfulExport).toHaveBeenCalledWith(SERVER_RENDERED, 'scene_a')
  })

  it('graphe sans dialogue enregistré : aucun export, aucune écriture', async () => {
    setGraph(null)

    const result = renderExport()
    await act(() => result.current.handleExportUnity())

    expect(graphAPI.saveGraphAndWrite).not.toHaveBeenCalled()
    expect(registerSuccessfulExport).not.toHaveBeenCalled()
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('invité'), 'error')
  })
})
