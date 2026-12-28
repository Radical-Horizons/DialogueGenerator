/** Bandeau de lecture seule : scène d'exemple, scène partagée, invité, scène modifiable. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import * as documentsAPI from '../../../api/documents'
import { useCopySceneStore } from '../../../hooks/useCopyScene'
import { useAuthStore } from '../../../store/authStore'
import { useGraphStore } from '../../../store/graphStore'
import { AppProviders } from '../../../testFixtures/AppProviders'
import { signInAs } from '../../../testFixtures/accounts'
import { SAMPLE_SCENE_ID } from '../../../utils/sampleScene'
import { SceneReadOnlyNote } from './SceneReadOnlyNote'

vi.mock('../../../api/documents', () => ({ copyDocument: vi.fn() }))

const note = () => screen.queryByTestId('scene-read-only-note')
const show = () => render(<SceneReadOnlyNote />, { wrapper: AppProviders })

beforeEach(() => {
  vi.clearAllMocks()
  useCopySceneStore.setState({ copying: false })
  signInAs('admin')
})
afterEach(() => useGraphStore.getState().resetGraph())

describe('SceneReadOnlyNote', () => {
  it('exemple, compte : dit quoi faire et copie', async () => {
    vi.mocked(documentsAPI.copyDocument).mockResolvedValue({ documentId: 'copie-1', title: 'Copie' })
    useGraphStore.setState({ documentId: SAMPLE_SCENE_ID, canEditDocument: false })
    show()
    expect(note()).toHaveTextContent("LECTURE SEULE · SCÈNE D'EXEMPLE—Pour la modifier :Copier la scène")
    fireEvent.click(screen.getByRole('button', { name: 'Copier la scène' }))
    await waitFor(() => expect(documentsAPI.copyDocument).toHaveBeenCalledWith(SAMPLE_SCENE_ID))
  })

  it('exemple, invité : se connecter, sans copier', () => {
    useAuthStore.setState({ isAuthenticated: true, user: { id: 'g', username: 'invité', role: 'guest', is_active: true } })
    useGraphStore.setState({ documentId: SAMPLE_SCENE_ID, canEditDocument: false })
    show()
    expect(note()).toHaveTextContent("LECTURE SEULE · SCÈNE D'EXEMPLE")
    expect(note()).toHaveTextContent('Se connecter pour écrire')
    expect(screen.queryByRole('button', { name: 'Copier la scène' })).toBeNull()
  })

  it('scène partagée en lecture : LECTURE SEULE seul ; modifiable : rien, sans rechargement', () => {
    useGraphStore.setState({ documentId: 'forge', canEditDocument: false })
    show()
    expect(note()?.textContent).toBe('LECTURE SEULE')
    act(() => useGraphStore.setState({ documentId: 'auberge', canEditDocument: true }))
    expect(note()).toBeNull()
  })
})
