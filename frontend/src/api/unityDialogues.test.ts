import { expect, it, vi } from 'vitest'
import { deleteDocument } from './documents'
import { deleteUnityDialogue } from './unityDialogues'

vi.mock('./documents', () => ({
  deleteDocument: vi.fn(),
}))

it('supprimer un fichier supprime son document, nommé sans extension', async () => {
  await deleteUnityDialogue('A #1.json')

  expect(deleteDocument).toHaveBeenCalledWith('A #1')
})
