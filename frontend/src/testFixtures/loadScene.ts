import { act } from '@testing-library/react'
import { vi } from 'vitest'
import * as documentsAPI from '../api/documents'
import { useGraphStore } from '../store/graphStore'
import { cloneJson } from '../utils/cloneJson'
import { UNITY_SCHEMA_VERSION } from '../utils/unitySchemaVersion'

/**
 * Ouvre une scène par la voie de l'app : le serveur rend `document`, sans disposition enregistrée, et
 * le store le lit. Le test simule `api/documents` (`vi.mock`). `openScene` pose des cartes toutes
 * faites ; celle-ci part du document.
 */
export async function loadScene(document: object, documentId: string): Promise<void> {
  vi.mocked(documentsAPI.getDocument).mockResolvedValueOnce({
    document: cloneJson(document) as Record<string, unknown>,
    schemaVersion: UNITY_SCHEMA_VERSION,
    revision: 1,
  })
  vi.mocked(documentsAPI.getLayout).mockResolvedValueOnce({ layout: {}, revision: 1 })
  // La disposition d'une première ouverture part aussitôt (`persistFirstLayout`).
  const putLayout = vi.mocked(documentsAPI.putLayout)
  if (!putLayout.getMockImplementation()) putLayout.mockResolvedValue({ revision: 1 })
  await act(() => useGraphStore.getState().loadDialogueByDocumentId(documentId))
}
