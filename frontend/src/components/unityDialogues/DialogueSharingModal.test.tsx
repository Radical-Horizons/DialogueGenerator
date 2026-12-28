/**
 * Tests DialogueSharingModal — co-éditeurs et ouverture aux invités.
 */
import { apiRefusal } from '../../testFixtures/apiErrors'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { DialogueSharingModal } from './DialogueSharingModal'
import * as dialoguePermissionsAPI from '../../api/dialoguePermissions'
import * as dialogueSharesAPI from '../../api/dialogueShares'
import { SCENE_BINDER_QUERY_KEY } from '../../utils/sceneBinderQuery'

vi.mock('../../api/dialogueShares', () => ({
  listDialogueShares: vi.fn(),
  createDialogueShare: vi.fn(),
  deleteDialogueShare: vi.fn(),
}))

vi.mock('../../api/dialoguePermissions', () => ({
  getDialoguePermissions: vi.fn(),
  putGuestVisibility: vi.fn(),
}))

const permissions = (guest_visible: boolean) => ({
  owner: { user_id: 'writer-a', username: 'writer-a' },
  co_editors: [],
  can_manage: true,
  guest_visible,
})

const queryClient = new QueryClient()

function openModal() {
  render(
    <QueryClientProvider client={queryClient}>
      <DialogueSharingModal documentId="doc-1" open onClose={vi.fn()} />
    </QueryClientProvider>
  )
}

describe('DialogueSharingModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(dialogueSharesAPI.listDialogueShares).mockResolvedValue([])
    vi.mocked(dialoguePermissionsAPI.getDialoguePermissions).mockResolvedValue(permissions(false))
  })

  it('charge la liste et invite un writer', async () => {
    const created = {
      document_id: 'doc-1',
      user_id: 'writer-b',
      username: 'writer-b',
      permission: 'writer',
      created_at: '2026-07-17T00:00:00Z',
    }
    vi.mocked(dialogueSharesAPI.createDialogueShare).mockResolvedValue(created)
    vi.mocked(dialogueSharesAPI.listDialogueShares)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([created])

    openModal()

    await waitFor(() => {
      expect(dialogueSharesAPI.listDialogueShares).toHaveBeenCalledWith('doc-1')
    })

    fireEvent.change(screen.getByTestId('dialogue-share-username'), {
      target: { value: 'writer-b' },
    })
    fireEvent.click(screen.getByTestId('dialogue-share-invite'))

    await waitFor(() => {
      expect(dialogueSharesAPI.createDialogueShare).toHaveBeenCalledWith(
        'doc-1',
        'writer-b'
      )
    })
    expect(await screen.findByTestId('dialogue-share-row-writer-b')).toBeInTheDocument()
  })

  it('révoque un co-éditeur listé', async () => {
    vi.mocked(dialogueSharesAPI.listDialogueShares).mockResolvedValue([
      {
        document_id: 'doc-1',
        user_id: 'writer-b',
        username: 'writer-b',
        permission: 'writer',
        created_at: '2026-07-17T00:00:00Z',
      },
    ])
    vi.mocked(dialogueSharesAPI.deleteDialogueShare).mockResolvedValue()

    openModal()

    expect(await screen.findByTestId('dialogue-share-row-writer-b')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('dialogue-share-revoke-writer-b'))

    await waitFor(() => {
      expect(dialogueSharesAPI.deleteDialogueShare).toHaveBeenCalledWith(
        'doc-1',
        'writer-b'
      )
    })
    await waitFor(() => {
      expect(screen.queryByTestId('dialogue-share-row-writer-b')).not.toBeInTheDocument()
    })
  })

  it('ouvre la scène aux invités dès le clic, et relit la liste des scènes', async () => {
    vi.mocked(dialoguePermissionsAPI.putGuestVisibility).mockResolvedValue(permissions(true))
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    openModal()

    const field = await screen.findByRole('switch', { name: 'Visible par les invités' })
    await waitFor(() => expect(field).toBeEnabled())
    expect(field).not.toBeChecked()
    expect(field).toHaveAccessibleDescription('Tout visiteur du site peut la lire, sans compte.')
    fireEvent.click(field)

    expect(field).toBeChecked()
    expect(dialoguePermissionsAPI.putGuestVisibility).toHaveBeenCalledWith('doc-1', true)
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: SCENE_BINDER_QUERY_KEY }))
  })

  it("revient à l'état du serveur quand le changement échoue", async () => {
    vi.mocked(dialoguePermissionsAPI.getDialoguePermissions).mockResolvedValue(permissions(true))
    vi.mocked(dialoguePermissionsAPI.putGuestVisibility).mockRejectedValue(apiRefusal('Panne'))
    openModal()

    const field = await screen.findByRole('switch', { name: 'Visible par les invités' })
    await waitFor(() => expect(field).toBeChecked())
    fireEvent.click(field)

    expect(await screen.findByRole('alert')).toHaveTextContent('Panne')
    expect(field).toBeChecked()
  })
})
