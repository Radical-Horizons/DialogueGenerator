import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as unityDialoguesAPI from '../../api/unityDialogues'
import { OWNER_ONLY_REASON } from '../../utils/inactiveReasons'
import { DialogueListContextMenu } from './DialogueListContextMenu'

vi.mock('../../api/unityDialogues', () => ({
  deleteUnityDialogue: vi.fn(),
}))

const dialogue = {
  filename: 'test_dialogue.json',
  file_path: '/data/test_dialogue.json',
  modified_time: '2026-04-08T12:00:00.000Z',
  size_bytes: 1024,
  title: 'Titre test',
  capabilities: {
    can_read: true,
    can_edit: true,
    can_delete: true,
    is_owner: true,
  },
}

describe('DialogueListContextMenu', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
  })

  it('affiche supprimer le dialogue et appelle l’API après confirmation', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const onDeleted = vi.fn().mockResolvedValue(undefined)
    vi.mocked(unityDialoguesAPI.deleteUnityDialogue).mockResolvedValue(undefined)

    render(
      <DialogueListContextMenu
        state={{ dialogue, clientX: 100, clientY: 120 }}
        onClose={onClose}
        onDeleted={onDeleted}
      />,
    )

    await user.click(screen.getByTestId('dialogue-list-context-delete'))

    await waitFor(() => {
      expect(unityDialoguesAPI.deleteUnityDialogue).toHaveBeenCalledWith('test_dialogue.json')
    })
    expect(onDeleted).toHaveBeenCalled()
    expect(onClose).toHaveBeenCalled()
  })

  it('affiche Télécharger et appelle onDownload (Story 5.4 AC #6)', async () => {
    const user = userEvent.setup()
    const onDownload = vi.fn()
    const onClose = vi.fn()

    render(
      <DialogueListContextMenu
        state={{ dialogue, clientX: 100, clientY: 120 }}
        onClose={onClose}
        onDownload={onDownload}
      />,
    )

    await user.click(screen.getByTestId('dialogue-list-context-download'))

    expect(onDownload).toHaveBeenCalledWith(dialogue)
    expect(onClose).toHaveBeenCalled()
  })

  it('dit avant le clic qui peut supprimer, et ne supprime rien', () => {
    render(
      <DialogueListContextMenu
        state={{
          dialogue: {
            ...dialogue,
            capabilities: {
              can_read: true,
              can_edit: true,
              can_delete: false,
              is_owner: false,
            },
          },
          clientX: 100,
          clientY: 120,
        }}
        onClose={vi.fn()}
      />,
    )

    const remove = screen.getByRole('menuitem', { name: 'Supprimer la scène' })
    expect(remove).toHaveAttribute('aria-disabled', 'true')
    expect(remove).toHaveAccessibleDescription(OWNER_ONLY_REASON)
    fireEvent.click(remove)
    expect(window.confirm).not.toHaveBeenCalled()
    expect(unityDialoguesAPI.deleteUnityDialogue).not.toHaveBeenCalled()
  })

  it('masque la suppression quand les capacités sont absentes', () => {
    const dialogueWithoutCapabilities = { ...dialogue, capabilities: undefined }
    render(
      <DialogueListContextMenu
        state={{
          dialogue: dialogueWithoutCapabilities,
          clientX: 100,
          clientY: 120,
        }}
        onClose={vi.fn()}
      />,
    )

    expect(screen.queryByTestId('dialogue-list-context-delete')).not.toBeInTheDocument()
  })

  it('clavier : le focus entre au premier élément ; ↓, ↑ (qui boucle), Début et Fin le déplacent', () => {
    render(
      <DialogueListContextMenu
        state={{ dialogue, clientX: 100, clientY: 120 }}
        autoFocusFirstItem
        onClose={vi.fn()}
        onSelect={vi.fn()}
        onValidateSchema={vi.fn()}
        onDownload={vi.fn()}
      />,
    )
    const menu = screen.getByRole('menu')
    const items = screen.getAllByRole('menuitem')
    expect(items).toHaveLength(4)
    expect(items[0]).toHaveFocus()
    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    expect(items[1]).toHaveFocus()
    fireEvent.keyDown(menu, { key: 'ArrowUp' })
    fireEvent.keyDown(menu, { key: 'ArrowUp' })
    expect(items[3]).toHaveFocus()
    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    expect(items[0]).toHaveFocus()
    fireEvent.keyDown(menu, { key: 'End' })
    expect(items[3]).toHaveFocus()
    fireEvent.keyDown(menu, { key: 'Home' })
    expect(items[0]).toHaveFocus()
  })
})
