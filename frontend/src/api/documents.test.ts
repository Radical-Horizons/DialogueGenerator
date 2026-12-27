import { expect, it, vi } from 'vitest'
import apiClient from './client'
import { deleteDocument, getDocument } from './documents'

vi.mock('./client', () => ({
  default: { get: vi.fn().mockResolvedValue({ data: {} }), delete: vi.fn().mockResolvedValue({}) },
}))

it('un nom de scène à espace, dièse ou pour cent reste un seul segment d’adresse', async () => {
  await getDocument('A #1 50%')
  await deleteDocument('A #1 50%')

  expect(apiClient.get).toHaveBeenCalledWith('/api/v1/documents/A%20%231%2050%25')
  expect(vi.mocked(apiClient.delete).mock.calls[0][0]).toBe('/api/v1/documents/A%20%231%2050%25')
})
