/**
 * Barre d'outils du graphe : « Valider le schéma » rend le verdict du fichier enregistré, et une
 * erreur du panneau mène à son nœud. L'export lui-même : `useUnityExport.test.ts`.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import type { Node } from 'reactflow'

vi.mock('../api/dialogues', () => ({
  previewUnityDialogueExport: vi.fn(),
  validateDocumentSchema: vi.fn(),
}))

import { validateDocumentSchema } from '../api/dialogues'
import { useGraphToolbar } from '../hooks/useGraphToolbar'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'
import { CONFORMING, refusal } from '../testFixtures/unityExport'

const toastMock = vi.fn()
const saveDialogue = vi.fn()
const initialGraphState = useGraphStore.getState()
const VALID_NODE_ID = 'node-a1b2c3d4e5f6789012345678abcdef01'

function openDialogue(): void {
  useGraphStore.setState({
    nodes: [
      {
        id: VALID_NODE_ID,
        type: 'dialogueNode',
        position: { x: 0, y: 0 },
        data: { stableId: VALID_NODE_ID, line: 'Bonjour', speaker: 'PNJ' },
      } as Node,
      { id: 'END', type: 'endNode', position: { x: 0, y: 200 }, data: { line: '' } } as Node,
    ],
    edges: [],
    documentId: 'scene_a',
    dialogueMetadata: { title: 'Scène A', filename: 'scene_a', node_count: 2, edge_count: 0 },
    hasUnsavedChanges: true,
    saveDialogue,
  })
}

function renderToolbar() {
  return renderHook(() => useGraphToolbar(toastMock, 'scene_a.json', false, false, 'LR')).result
}

beforeEach(() => {
  vi.clearAllMocks()
  saveDialogue.mockImplementation(async () => {
    useGraphStore.setState({ hasUnsavedChanges: false })
    return { success: true, filename: 'scene_a', json_content: '' }
  })
  openDialogue()
})

afterEach(() => {
  useGraphStore.setState(initialGraphState, true)
})

describe('useGraphToolbar — validation du schéma Unity', () => {
  it('enregistre puis montre le verdict du document enregistré ; second appui : referme', async () => {
    vi.mocked(validateDocumentSchema).mockResolvedValue(refusal('[nodes.0.choices.0] choiceId is required'))
    const result = renderToolbar()

    await act(async () => result.current.handleToggleSchemaValidation())

    expect(saveDialogue).toHaveBeenCalledTimes(1)
    expect(validateDocumentSchema).toHaveBeenCalledExactlyOnceWith('scene_a')
    expect(result.current.schemaValidation).toMatchObject({
      isOpen: true,
      isLoading: false,
      isValid: false,
      errors: ['[nodes.0.choices.0] choiceId is required'],
    })

    await act(async () => result.current.handleToggleSchemaValidation())
    expect(result.current.schemaValidation.isOpen).toBe(false)
    expect(validateDocumentSchema).toHaveBeenCalledTimes(1)
  })

  it('document conforme : verdict favorable', async () => {
    vi.mocked(validateDocumentSchema).mockResolvedValue(CONFORMING)
    const result = renderToolbar()
    await act(async () => result.current.handleToggleSchemaValidation())
    expect(result.current.schemaValidation).toMatchObject({ isOpen: true, isValid: true, errorCount: 0 })
  })

  it('serveur injoignable : le panneau le dit au lieu de rester en attente', async () => {
    vi.mocked(validateDocumentSchema).mockRejectedValue(new Error('Serveur occupé'))
    const result = renderToolbar()
    await act(async () => result.current.handleToggleSchemaValidation())
    expect(result.current.schemaValidation).toMatchObject({
      isOpen: true,
      isLoading: false,
      isValid: false,
      errors: ['Serveur occupé'],
    })
  })

  it('une erreur du panneau mène à son nœud ([nodes.N…])', () => {
    const focusSpy = vi.spyOn(useGraphViewStore.getState(), 'focusNode')
    const result = renderToolbar()
    act(() => {
      result.current.handleSchemaIssueClick({
        code: 'missing_choice_id',
        message: '[nodes.0.choices.0] choiceId is required',
        path: 'nodes.0.choices.0',
      })
    })
    expect(focusSpy).toHaveBeenCalledWith(VALID_NODE_ID)
    focusSpy.mockRestore()
  })
})
