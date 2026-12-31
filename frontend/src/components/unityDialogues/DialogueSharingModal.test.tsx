/**
 * Fenêtre « Partager » : ouverture aux invités, et à qui elle revient.
 */
import { apiRefusal } from '../../testFixtures/apiErrors'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { DialogueSharingModal } from './DialogueSharingModal'
import * as dialoguePermissionsAPI from '../../api/dialoguePermissions'
import { OWNER_ONLY_REASON } from '../../utils/inactiveReasons'
import { SCENE_BINDER_QUERY_KEY } from '../../utils/sceneBinderQuery'

vi.mock('../../api/dialoguePermissions', () => ({
  getDialoguePermissions: vi.fn(),
  putGuestVisibility: vi.fn(),
}))

const permissions = (guest_visible: boolean, can_manage = true) => ({ can_manage, guest_visible })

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
    vi.mocked(dialoguePermissionsAPI.getDialoguePermissions).mockResolvedValue(permissions(false))
  })

  it("un collègue du propriétaire lit l'état de la case sans pouvoir le changer, raison à l'appui", async () => {
    vi.mocked(dialoguePermissionsAPI.getDialoguePermissions).mockResolvedValue(permissions(true, false))
    openModal()

    const field = await screen.findByRole('switch', { name: 'Visible par les invités' })
    await waitFor(() => expect(field).toBeChecked())
    fireEvent.click(field)

    expect(field).toBeChecked()
    expect(screen.getByTestId('inactive-reason')).toHaveTextContent(OWNER_ONLY_REASON)
    expect(dialoguePermissionsAPI.putGuestVisibility).not.toHaveBeenCalled()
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
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith(expect.objectContaining({ queryKey: SCENE_BINDER_QUERY_KEY })))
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
