/**
 * ALT+N global (story 20.5, lot C) : crée une scène depuis n'importe quelle page protégée,
 * un seul PUT par geste, rien pour l'invité, saisie du graphe enregistrée d'abord.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import * as documentsAPI from '../../../api/documents'
import { useAuthStore } from '../../../store/authStore'
import { useGraphStore } from '../../../store/graphStore'
import { NEW_SCENE_FORBIDDEN, NEW_SCENE_SAVE_FAILED, useNewSceneStore } from '../../../hooks/useNewScene'
import { toastManager } from '../../../store/toastStore'
import { NewSceneShortcut } from './NewSceneShortcut'

vi.mock('../../../api/documents', () => ({ putDocument: vi.fn() }))

function LocationProbe() {
  const location = useLocation()
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>
}

function renderAt(entry: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <NewSceneShortcut />
        <Routes>
          <Route path="*" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const pressAltN = (init: Partial<KeyboardEventInit> = {}) =>
  fireEvent.keyDown(window, { key: 'n', code: 'KeyN', altKey: true, ...init })

const realSaveDialogue = useGraphStore.getState().saveDialogue

describe('NewSceneShortcut (ALT+N)', () => {
  beforeEach(() => {
    useGraphStore.setState({ saveDialogue: realSaveDialogue })
    useAuthStore.setState({
      user: { id: 'w', username: 'marc', role: 'writer', is_active: true },
      isAuthenticated: true,
    })
    useGraphStore.getState().resetGraph()
    useNewSceneStore.setState({ creating: false, error: null })
    vi.mocked(documentsAPI.putDocument).mockResolvedValue({ revision: 1 } as never)
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('depuis l’onglet Générer (`/`) : scène créée puis ouverte en vue Graphe', async () => {
    renderAt('/')
    pressAltN()

    await waitFor(() =>
      expect(screen.getByTestId('location').textContent).toMatch(/^\/scene\?scene=scene_[0-9a-f]{8}&vue=graphe$/),
    )
    const [id, body] = vi.mocked(documentsAPI.putDocument).mock.calls[0]
    expect(id).toMatch(/^scene_[0-9a-f]{8}$/)
    expect(body).toMatchObject({ createOnly: true, revision: 1, validationMode: 'draft' })
    expect(screen.getByTestId('location').textContent).toContain(`scene=${id}&`)
  })

  it('lit la touche physique : Option+N sous macOS (caractère mort) crée aussi', async () => {
    renderAt('/usage')
    pressAltN({ key: 'Dead' })
    await waitFor(() => expect(documentsAPI.putDocument).toHaveBeenCalledTimes(1))
  })

  it('double geste pendant la création : un seul PUT', async () => {
    let release: () => void = () => {}
    vi.mocked(documentsAPI.putDocument).mockImplementation(
      () => new Promise((resolve) => (release = () => resolve({ revision: 1 } as never))),
    )
    renderAt('/scene')
    pressAltN()
    await waitFor(() => expect(documentsAPI.putDocument).toHaveBeenCalledTimes(1))
    pressAltN()
    pressAltN()
    await act(async () => release())
    await waitFor(() => expect(screen.getByTestId('location').textContent).toMatch(/scene=scene_/))
    expect(documentsAPI.putDocument).toHaveBeenCalledTimes(1)
  })

  it('écriture refusée par le serveur (403) : message clair, rien d’ouvert', async () => {
    vi.mocked(documentsAPI.putDocument).mockRejectedValue(
      Object.assign(new Error('refus'), { response: { status: 403, data: { error: { code: 'dialogue_access_denied' } } } }),
    )
    renderAt('/scene')
    pressAltN()
    await waitFor(() => expect(useNewSceneStore.getState().error).toBe(NEW_SCENE_FORBIDDEN))
    expect(documentsAPI.putDocument).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('location').textContent).toBe('/scene')
  })

  it('depuis un champ de saisie : ALT+N ne fait rien (Option+N sous macOS y tape ñ)', async () => {
    renderAt('/scene')
    const field = document.createElement('textarea')
    document.body.appendChild(field)
    field.focus()
    fireEvent.keyDown(field, { key: 'Dead', code: 'KeyN', altKey: true })
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10))
    })
    expect(documentsAPI.putDocument).not.toHaveBeenCalled()
    field.remove()
  })

  it('touche maintenue : la répétition automatique ne crée pas d’autre scène', async () => {
    renderAt('/scene')
    pressAltN()
    await waitFor(() => expect(screen.getByTestId('location').textContent).toMatch(/scene=scene_/))
    pressAltN({ repeat: true })
    pressAltN({ repeat: true })
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10))
    })
    expect(documentsAPI.putDocument).toHaveBeenCalledTimes(1)
  })

  it('échec hors de `/scene` : toast d’erreur (ni Accueil ni classeur pour le dire)', async () => {
    const show = vi.spyOn(toastManager, 'show')
    vi.mocked(documentsAPI.putDocument).mockRejectedValue(
      Object.assign(new Error('refus'), { response: { status: 403 } }),
    )
    renderAt('/usage')
    pressAltN()
    await waitFor(() => expect(show).toHaveBeenCalledWith(NEW_SCENE_FORBIDDEN, 'error', undefined, undefined))
    show.mockRestore()
  })

  it('échec sur `/scene` : pas de toast, l’Accueil ou le classeur le disent', async () => {
    const show = vi.spyOn(toastManager, 'show')
    vi.mocked(documentsAPI.putDocument).mockRejectedValue(
      Object.assign(new Error('refus'), { response: { status: 403 } }),
    )
    renderAt('/scene')
    pressAltN()
    await waitFor(() => expect(useNewSceneStore.getState().error).toBe(NEW_SCENE_FORBIDDEN))
    expect(show).not.toHaveBeenCalled()
    show.mockRestore()
  })

  it('invité : ALT+N sans effet, aucun PUT', async () => {
    useAuthStore.setState({
      user: { id: 'g', username: 'invité', role: 'guest', is_active: true },
      isAuthenticated: true,
    })
    renderAt('/scene')
    pressAltN()
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10))
    })
    expect(documentsAPI.putDocument).not.toHaveBeenCalled()
    expect(screen.getByTestId('location').textContent).toBe('/scene')
  })

  it('saisie en attente dans le graphe : enregistrée d’abord ; refus = aucune scène créée', async () => {
    const saveDialogue = vi.fn().mockRejectedValue(new Error('réseau'))
    useGraphStore.setState({
      documentId: 'forgeron',
      dialogueMetadata: { ...useGraphStore.getState().dialogueMetadata, filename: 'forgeron.json' },
      hasUnsavedChanges: true,
      clientSeq: 3,
      saveDialogue,
    })
    renderAt('/scene?scene=forgeron&vue=graphe')
    pressAltN()

    await waitFor(() => expect(useNewSceneStore.getState().error).toBe(NEW_SCENE_SAVE_FAILED))
    expect(saveDialogue).toHaveBeenCalledTimes(1)
    expect(documentsAPI.putDocument).not.toHaveBeenCalled()
    expect(screen.getByTestId('location').textContent).toBe('/scene?scene=forgeron&vue=graphe')
  })

  it('saisie en attente enregistrée, puis la scène est créée', async () => {
    const saveDialogue = vi.fn().mockImplementation(async () => {
      useGraphStore.setState({ hasUnsavedChanges: false })
      return { success: true }
    })
    useGraphStore.setState({
      documentId: 'forgeron',
      dialogueMetadata: { ...useGraphStore.getState().dialogueMetadata, filename: 'forgeron.json' },
      hasUnsavedChanges: true,
      clientSeq: 3,
      saveDialogue,
    })
    renderAt('/scene?scene=forgeron&vue=graphe')
    pressAltN()

    await waitFor(() => expect(documentsAPI.putDocument).toHaveBeenCalledTimes(1))
    expect(saveDialogue.mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(documentsAPI.putDocument).mock.invocationCallOrder[0],
    )
  })
})
