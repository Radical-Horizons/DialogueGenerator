/**
 * Section Éditer de bout en bout (UnityDialogueDetails → UnityDialogueEditor) :
 * changer de dialogue enregistre l'édition en cours dans le dialogue quitté.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import * as documentsAPI from '../../api/documents'
import { useAuthStore } from '../../store/authStore'
import { UnityDialogueDetails } from '../unityDialogues/UnityDialogueDetails'
import type { UnityDialogueNode } from '../../types/api'

vi.mock('../../api/documents', () => ({
  getDocument: vi.fn(),
  putDocument: vi.fn(),
  putDocumentKeepalive: vi.fn(),
  deleteDocument: vi.fn(),
}))

vi.mock('../unityDialogues/DialogueSharingModal', () => ({ DialogueSharingModal: () => null }))
vi.mock('../unityDialogues/DialoguePermissionsPanel', () => ({ DialoguePermissionsPanel: () => null }))
vi.mock('../unityDialogues/DialogueMetadataPanel', () => ({ DialogueMetadataPanel: () => null }))

function documentFor(line: string, flag = 'FLAG_A') {
  return {
    document: { schemaVersion: '1.2.0', nodes: [{ id: 'START', speaker: 'NPC', line, consequences: { flag } }] },
    schemaVersion: '1.2.0',
    revision: 1,
    capabilities: { can_read: true, can_edit: true, can_delete: true, is_owner: true },
  }
}

describe('Éditer — changement de dialogue', () => {
  beforeEach(() => {
    vi.mocked(documentsAPI.getDocument).mockReset()
    vi.mocked(documentsAPI.putDocument).mockReset().mockResolvedValue({ revision: 2 })
    useAuthStore.setState({
      user: { id: 'w', username: 'w', role: 'writer', is_active: true },
    })
  })

  // Stories 18.5b et 18.7 : les textes s'écrivent dans la scène ; le flag reste éditable ici.
  it('enregistre la frappe en cours dans le dialogue quitté, pas dans le suivant', async () => {
    vi.mocked(documentsAPI.getDocument).mockImplementation(async (id: string) =>
      id === 'A' ? documentFor('Ligne A', 'FLAG_A') : documentFor('Ligne B', 'FLAG_B'),
    )
    const { rerender } = render(<UnityDialogueDetails filename="A.json" onClose={vi.fn()} />)
    const field = await screen.findByDisplayValue('FLAG_A')
    fireEvent.change(field, { target: { value: 'FLAG_A_SUITE' } })

    rerender(<UnityDialogueDetails filename="B.json" onClose={vi.fn()} />)

    await waitFor(() => expect(documentsAPI.putDocument).toHaveBeenCalledTimes(1))
    const [docId, body] = vi.mocked(documentsAPI.putDocument).mock.calls[0]
    expect(docId).toBe('A')
    expect((body.document.nodes as UnityDialogueNode[])[0].consequences?.flag).toBe('FLAG_A_SUITE')
    expect((body.document.nodes as UnityDialogueNode[])[0].line).toBe('Ligne A')
    expect(await screen.findByDisplayValue('FLAG_B')).toBeInTheDocument()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(documentsAPI.putDocument).toHaveBeenCalledTimes(1)
  })

  it('lien « OUVRIR DANS LA SCÈNE » vers la même scène (story 20.5, lot C)', async () => {
    vi.mocked(documentsAPI.getDocument).mockResolvedValue(documentFor('Ligne A'))
    render(<UnityDialogueDetails filename="forgeron.json" onClose={vi.fn()} />)
    const link = await screen.findByTestId('edition-open-in-scene')
    expect(link).toHaveAttribute('href', '/scene?scene=forgeron&vue=graphe')
    expect(link).toHaveTextContent('OUVRIR DANS LA SCÈNE')
  })

  it('réplique en lecture seule avec un lien « Écrire dans la scène » vers la vue Script (story 18.5b)', async () => {
    vi.mocked(documentsAPI.getDocument).mockResolvedValue(documentFor('*Il pose le marteau.* Bonjour.'))
    render(<UnityDialogueDetails filename="forgeron.json" onClose={vi.fn()} />)
    const line = await screen.findByTestId('edition-line-readonly')
    expect(line).toHaveTextContent('Il pose le marteau.')
    expect(line).toHaveTextContent('Bonjour.')
    expect(line.querySelector('textarea')).toBeNull()
    expect(screen.queryByDisplayValue('*Il pose le marteau.* Bonjour.')).not.toBeInTheDocument()
    expect(screen.getByTestId('edition-write-in-scene')).toHaveAttribute('href', '/scene?scene=forgeron&vue=script')
  })

  it('scène neuve sans réplique : le lien vers la scène reste là', async () => {
    vi.mocked(documentsAPI.getDocument).mockResolvedValue({
      ...documentFor('x'),
      document: { schemaVersion: '1.2.0', title: 'Nouvelle scène', nodes: [] },
    })
    render(<UnityDialogueDetails filename="scene_0a1b2c3d.json" onClose={vi.fn()} />)
    const link = await screen.findByTestId('edition-open-in-scene')
    expect(link).toHaveAttribute('href', '/scene?scene=scene_0a1b2c3d&vue=graphe')
  })

  it('la condition garde les espaces tapés', async () => {
    vi.mocked(documentsAPI.getDocument).mockResolvedValue({
      ...documentFor('Ligne A'),
      document: {
        schemaVersion: '1.2.0',
        nodes: [
          {
            id: 'START',
            speaker: 'NPC',
            line: 'Ligne A',
            choices: [{ choiceId: 'go', text: 'Partir', targetNode: 'END' }],
          },
        ],
      },
    })
    render(<UnityDialogueDetails filename="A.json" onClose={vi.fn()} />)
    const field = await screen.findByPlaceholderText('FLAG_NAME')

    fireEvent.change(field, { target: { value: 'NOT ' } })

    expect(field).toHaveValue('NOT ')
  })

  it('en invité, le dialogue s’affiche en lecture seule', async () => {
    useAuthStore.setState({
      user: { id: 'g', username: 'guest', role: 'guest', is_active: true },
    })
    vi.mocked(documentsAPI.getDocument).mockResolvedValue({
      ...documentFor('Ligne A'),
      capabilities: { can_read: true, can_edit: false, can_delete: false, is_owner: false },
    })
    render(<UnityDialogueDetails filename="A.json" onClose={vi.fn()} />)
    expect(await screen.findByDisplayValue('FLAG_A')).toBeDisabled()
    expect(screen.getByTestId('edition-speaker-readonly')).toHaveTextContent('NPC')
    expect(screen.getByTestId('edition-line-readonly')).toHaveTextContent('Ligne A')
    expect(screen.getByTestId('unity-dialogue-editor-readonly')).toHaveTextContent(/mode invité/i)
  })
})
